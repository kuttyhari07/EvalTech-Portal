import crypto from 'crypto';
import Razorpay from 'razorpay';
import { config } from '../config/env';
import { Payment, Subscription, SubscriptionPlan, User, Organization } from '../models';

export interface CreateOrderParams {
  planId: string;
  targetType: 'staff' | 'organization';
  targetId: string;
  billingCycle: 'monthly' | 'yearly';
}

export class RazorpayService {
  private static instance: Razorpay | null = null;

  static isConfigured(): boolean {
    return (
      Boolean(config.RAZORPAY_KEY_ID) &&
      Boolean(config.RAZORPAY_KEY_SECRET) &&
      config.RAZORPAY_KEY_ID !== 'rzp_test_placeholder_key' &&
      config.RAZORPAY_KEY_SECRET !== 'rzp_test_placeholder_secret'
    );
  }

  private static createHttpError(message: string, statusCode: number): Error & { statusCode: number; isOperational: boolean } {
    const err = new Error(message) as Error & { statusCode: number; isOperational: boolean };
    err.statusCode = statusCode;
    err.isOperational = true;
    return err;
  }

  /**
   * Creates an order directly on Razorpay Orders API (amount in paise, minimum 100 paise).
   */
  static async createGatewayOrder(params: {
    amount: number; // paise
    currency?: string;
    receipt?: string;
    notes?: Record<string, string>;
  }) {
    const amountPaise = Math.round(Number(params.amount));
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      throw this.createHttpError('Minimum order amount is 100 paise (INR 1.00).', 400);
    }

    const currency = (params.currency || 'INR').toUpperCase();
    const receipt = params.receipt || `rcpt_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    const client = this.getClient();
    if (!client) {
      throw this.createHttpError('Razorpay credentials are not configured.', 401);
    }

    try {
      const order = await client.orders.create({
        amount: amountPaise,
        currency,
        receipt,
        notes: params.notes,
      });

      return {
        order_id: order.id,
        amount: Number(order.amount),
        currency: order.currency,
        receipt: order.receipt || receipt,
        key_id: config.RAZORPAY_KEY_ID,
      };
    } catch (err: any) {
      const apiStatus = err?.statusCode || err?.error?.statusCode;
      const errDesc =
        err?.error?.description ||
        err?.description ||
        err?.message ||
        'Failed to create Razorpay order';

      if (apiStatus === 401 || /authentication failed/i.test(String(errDesc))) {
        throw this.createHttpError(`Razorpay authentication failed: ${errDesc}`, 401);
      }

      throw this.createHttpError(`Razorpay order creation failed: ${errDesc}`, 500);
    }
  }

  static getClient(): Razorpay | null {
    if (!this.instance && this.isConfigured()) {
      this.instance = new Razorpay({
        key_id: config.RAZORPAY_KEY_ID,
        key_secret: config.RAZORPAY_KEY_SECRET,
      });
    }
    return this.instance;
  }

  /**
   * Creates an order for Razorpay checkout.
   */
  static async createOrder(params: CreateOrderParams) {
    const plan = await SubscriptionPlan.findById(params.planId);
    if (!plan) {
      throw new Error('Subscription plan not found');
    }

    const amount = params.billingCycle === 'yearly' ? plan.priceYearly : plan.priceMonthly;
    if (amount <= 0) {
      throw this.createHttpError('Free plans do not require payment processing', 400);
    }

    const amountPaise = Math.round(amount * 100);
    if (amountPaise < 100) {
      throw this.createHttpError('Minimum order amount is 100 paise (INR 1.00).', 400);
    }

    const receipt = `rcpt_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const invoiceNumber = `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;

    let razorpayOrderId = `order_sim_${Date.now()}`;
    const isTestMode = !this.isConfigured();

    if (!isTestMode) {
      const gatewayOrder = await this.createGatewayOrder({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          planId: plan._id.toString(),
          targetType: params.targetType,
          targetId: params.targetId,
          billingCycle: params.billingCycle,
        },
      });
      razorpayOrderId = gatewayOrder.order_id;
    } else {
      console.log(`[Razorpay] Sandbox/Test mode active. Generated simulated order: ${razorpayOrderId}`);
    }

    // Record pending payment in database
    const payment = await Payment.create({
      targetType: params.targetType,
      targetId: params.targetId,
      planId: plan._id,
      paymentMethod: 'razorpay',
      razorpayOrderId,
      amount,
      currency: 'INR',
      status: 'created',
      receipt,
      invoiceNumber,
      metadata: {
        billingCycle: params.billingCycle,
        planName: plan.name,
        testMode: isTestMode,
      },
    });

    return {
      orderId: razorpayOrderId,
      order_id: razorpayOrderId,
      amount,
      amountPaise,
      currency: 'INR',
      keyId: config.RAZORPAY_KEY_ID,
      key_id: config.RAZORPAY_KEY_ID,
      paymentId: payment._id,
      plan: {
        id: plan._id,
        name: plan.name,
        tier: plan.tier,
        maxStudents: plan.maxStudents,
      },
      isTestMode,
    };
  }

  /**
   * Cryptographically verifies payment signature received after checkout.
   */
  static verifyPaymentSignature(
    orderId: string,
    paymentId: string,
    signature: string
  ): boolean {
    if (!this.isConfigured()) {
      // In development / demo test mode when credentials are placeholders
      console.log('[Razorpay] Sandbox test mode: accepting simulated payment verification');
      return true;
    }

    if (!orderId || !paymentId || !signature) {
      return false;
    }

    const generatedSignature = crypto
      .createHmac('sha256', config.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(generatedSignature, 'utf8');
    const actualBuf = Buffer.from(signature, 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  /**
   * Completes the payment and activates/upgrades the subscription.
   */
  static async finalizePayment(params: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) {
    const isValid = this.verifyPaymentSignature(
      params.razorpayOrderId,
      params.razorpayPaymentId,
      params.razorpaySignature
    );

    if (!isValid) {
      throw this.createHttpError('Payment verification failed. Invalid cryptographic signature.', 400);
    }

    const payment = await Payment.findOne({ razorpayOrderId: params.razorpayOrderId });
    if (!payment) {
      throw this.createHttpError(`Payment record not found for order ${params.razorpayOrderId}`, 404);
    }

    // Avoid duplicate processing (idempotency)
    if (payment.status === 'captured') {
      return { success: true, payment, alreadyProcessed: true };
    }

    const plan = await SubscriptionPlan.findById(payment.planId);
    if (!plan) {
      throw new Error('Associated plan not found');
    }

    const billingCycle = payment.metadata?.billingCycle || 'monthly';
    const periodStart = new Date();
    const periodEnd = new Date();
    if (billingCycle === 'yearly') {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    // Update or create active subscription
    const subscription = await Subscription.findOneAndUpdate(
      { targetType: payment.targetType, targetId: payment.targetId },
      {
        targetType: payment.targetType,
        targetId: payment.targetId,
        planId: plan._id,
        tier: plan.tier,
        studentCapacity: plan.maxStudents,
        billingCycle,
        status: 'active',
        razorpaySubscriptionId: params.razorpayPaymentId,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        autoRenew: true,
      },
      { upsert: true, returnDocument: 'after' }
    );

    payment.status = 'captured';
    payment.paymentMethod = 'razorpay';
    payment.razorpayPaymentId = params.razorpayPaymentId;
    payment.razorpaySignature = params.razorpaySignature;
    payment.subscriptionId = subscription._id;
    await payment.save();

    console.log(
      `[Razorpay] Successfully activated ${plan.name} plan for ${payment.targetType} ${payment.targetId}`
    );

    return {
      success: true,
      subscription,
      payment,
    };
  }

  /**
   * Verifies Razorpay Webhook signature
   */
  static verifyWebhookSignature(payload: string, signature: string): boolean {
    if (!config.RAZORPAY_WEBHOOK_SECRET || config.RAZORPAY_WEBHOOK_SECRET === 'whsec_placeholder_secret') {
      return true;
    }
    const expected = crypto
      .createHmac('sha256', config.RAZORPAY_WEBHOOK_SECRET)
      .update(payload)
      .digest('hex');
    return expected === signature;
  }
}
