export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: Record<string, any>;
  };
}

export interface RazorpayCheckoutConfig {
  key: string;
  amount: number; // paise
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  onSuccess: (response: RazorpaySuccessResponse) => void | Promise<void>;
  onDismiss?: () => void;
  onFailure?: (failure: RazorpayFailureResponse) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, any>) => {
      open: () => void;
      on: (event: string, callback: (payload: any) => void) => void;
    };
  }
}

async function ensureRazorpayLoaded(): Promise<NonNullable<Window['Razorpay']>> {
  if (window.Razorpay) {
    return window.Razorpay;
  }

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay Checkout script.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Razorpay Checkout script.'));
    document.body.appendChild(script);
  });

  if (!window.Razorpay) {
    throw new Error('Razorpay Checkout SDK is unavailable in this browser.');
  }

  return window.Razorpay;
}

export async function openRazorpayCheckout(cfg: RazorpayCheckoutConfig): Promise<void> {
  const RazorpayConstructor = await ensureRazorpayLoaded();

  const instance = new RazorpayConstructor({
    key: cfg.key,
    amount: cfg.amount,
    currency: cfg.currency || 'INR',
    name: cfg.name,
    description: cfg.description,
    order_id: cfg.order_id,
    prefill: cfg.prefill,
    theme: cfg.theme || { color: '#4F46E5' },
    handler: (response: RazorpaySuccessResponse) => {
      cfg.onSuccess(response);
    },
    modal: {
      ondismiss: () => {
        cfg.onDismiss?.();
      },
    },
  });

  instance.on('payment.failed', (failure: RazorpayFailureResponse) => {
    cfg.onFailure?.(failure);
  });

  instance.open();
}
