import { Response } from 'express';
import { SubscriptionPlan, Subscription, Payment } from '../models';
import { AuthRequest } from '../middleware/auth';
import { sendSuccess, sendError } from '../utils/response';
import { CapacityService } from '../services/capacity.service';
import { RazorpayService } from '../services/razorpay.service';
import { INITIAL_PLANS } from '../constants';
import { recordAuditLog } from '../utils/audit';

export class SubscriptionController {
  static async listPlans(req: AuthRequest, res: Response): Promise<void> {
    // Upsert / sync initial plans so features, student capacity, and pricing are always synchronized
    for (const p of INITIAL_PLANS) {
      await SubscriptionPlan.findOneAndUpdate(
        { slug: p.slug },
        { $set: p },
        { upsert: true, returnDocument: 'after' }
      );
    }

    const plans = await SubscriptionPlan.find({ isActive: true }).sort({ maxStudents: 1 });
    sendSuccess(res, plans);
  }

  static async getMySubscription(req: AuthRequest, res: Response): Promise<void> {
    const userId = req.user!.userId;
    const orgId = req.user?.organizationId;
    const targetType = orgId ? 'organization' : 'staff';
    const targetId = orgId || userId;

    const [subscription, capacityCheck] = await Promise.all([
      CapacityService.getActiveSubscription(targetType, targetId),
      CapacityService.verifyCapacity(targetType, targetId, 0),
    ]);

    // Fetch recent payments
    const payments = await Payment.find({ targetType, targetId }).sort({ createdAt: -1 }).limit(10);

    sendSuccess(res, {
      subscription,
      capacity: capacityCheck,
      paymentHistory: payments,
    });
  }

  static async createCheckoutOrder(req: AuthRequest, res: Response): Promise<void> {
    const { planId, billingCycle = 'monthly', amount, currency = 'INR', receipt } = req.body;

    // 1. Direct amount-based order creation (POST /api/create-order)
    if (!planId && amount !== undefined) {
      const numericAmount = Number(amount);
      if (!Number.isFinite(numericAmount) || Math.round(numericAmount) < 100) {
        sendError(res, 'Invalid amount. Minimum order amount is 100 paise (INR 1.00).', 400);
        return;
      }

      const gatewayOrder = await RazorpayService.createGatewayOrder({
        amount: numericAmount,
        currency,
        receipt,
      });

      res.status(200).json({
        success: true,
        message: 'Order initialized for checkout.',
        ...gatewayOrder,
        data: gatewayOrder,
      });
      return;
    }

    // 2. Plan-based subscription checkout requires authenticated user
    if (!req.user) {
      sendError(res, 'Authentication required. Please sign in.', 401);
      return;
    }

    const userId = req.user.userId;
    const orgId = req.user.organizationId;
    const targetType = orgId ? 'organization' : 'staff';
    const targetId = orgId || userId;

    if (!planId) {
      sendError(res, 'Plan ID or amount (in paise) is required for checkout.', 400);
      return;
    }

    const orderData = await RazorpayService.createOrder({
      planId,
      targetType,
      targetId: targetId.toString(),
      billingCycle,
    });

    res.status(200).json({
      success: true,
      message: 'Order initialized for checkout.',
      order_id: orderData.order_id,
      amount: orderData.amountPaise,
      currency: orderData.currency,
      key_id: orderData.key_id,
      data: orderData,
    });
  }

  static async verifyPayment(req: AuthRequest, res: Response): Promise<void> {
    const orderId: string | undefined = req.body.razorpay_order_id || req.body.razorpayOrderId;
    const paymentId: string | undefined = req.body.razorpay_payment_id || req.body.razorpayPaymentId;
    const signature: string | undefined = req.body.razorpay_signature || req.body.razorpaySignature;

    if (!orderId || !paymentId || !signature) {
      sendError(
        res,
        'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
        400
      );
      return;
    }

    const isValid = RazorpayService.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isValid) {
      sendError(res, 'Payment verification failed. Invalid cryptographic signature.', 400);
      return;
    }

    const existingPayment = await Payment.findOne({ razorpayOrderId: orderId });
    if (!existingPayment) {
      res.status(200).json({
        success: true,
        verified: true,
        order_id: orderId,
        payment_id: paymentId,
        message: 'Payment signature verified successfully!',
        data: { verified: true, order_id: orderId, payment_id: paymentId },
      });
      return;
    }

    const result = await RazorpayService.finalizePayment({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
    });

    if (req.user) {
      await recordAuditLog({
        req,
        action: 'SUBSCRIPTION_UPGRADE',
        entity: 'Subscription',
        entityId: result.subscription?._id.toString(),
        metadata: {
          tier: result.subscription?.tier,
          capacity: result.subscription?.studentCapacity,
        },
      });
    }

    sendSuccess(res, result, 'Payment verified and plan upgraded successfully!');
  }

  static async updatePlan(req: AuthRequest, res: Response): Promise<void> {
    const { id } = req.params;
    const data = req.body;

    const plan = await SubscriptionPlan.findByIdAndUpdate(
      id,
      {
        $set: {
          name: data.name,
          maxStudents: data.maxStudents,
          priceMonthly: data.priceMonthly,
          priceYearly: data.priceYearly,
          features: data.features,
          aiQuestionsPerMonth: data.aiQuestionsPerMonth,
          isActive: data.isActive,
        },
      },
      { returnDocument: 'after' }
    );

    if (!plan) {
      sendError(res, 'Plan not found', 404);
      return;
    }

    await recordAuditLog({
      req,
      action: 'PLAN_UPDATE',
      entity: 'SubscriptionPlan',
      entityId: plan._id.toString(),
      metadata: { planName: plan.name },
    });

    sendSuccess(res, plan, 'Subscription plan updated.');
  }
}
