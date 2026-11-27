"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useTranslations } from "next-intl";
import { CheckCircle2, Clock3, CreditCard, FileText, Mail } from "lucide-react";
import { toast } from "sonner";

import { StorePublished } from "@/components/pages/Register/components/StorePublished";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_BASE_URL } from "@/lib/constants";

const PACKAGE_SUBSCRIPTION_STORAGE_KEY = "deliverywayPackageSubscription";
const TENANT_SIGNUP_TOKEN_STORAGE_KEY = "tenantSignupToken";

type StoredSubscription = {
  auth?: {
    accessToken?: unknown;
    ownerId?: unknown;
    refreshToken?: unknown;
  };
  emailVerified?: boolean;
  formData?: PublishedFormSummary;
  registration?: {
    branchId?: unknown;
    branchAdminCredentials?: {
      email?: unknown;
      password?: unknown;
    };
    email?: unknown;
    ownerId?: unknown;
    restaurant?: {
      id?: unknown;
      restaurantId?: unknown;
    };
    restaurantId?: unknown;
    tenantId?: unknown;
    user?: {
      email?: unknown;
      firstName?: unknown;
      lastName?: unknown;
    };
  };
  subscription?: {
    id?: unknown;
    packagePlanId?: unknown;
    paymentRequiredNow?: unknown;
    paymentStatus?: unknown;
    plan?: {
      billingInterval?: unknown;
      billingModel?: unknown;
      currency?: unknown;
      name?: unknown;
      planPrice?: unknown;
      trialDays?: unknown;
    };
    status?: unknown;
  };
};

type PublishedFormSummary = {
  branch?: {
    name?: string;
  };
  restaurant?: {
    name?: string;
  };
  tenant?: {
    name?: string;
  };
  user?: {
    email?: string;
    password?: string;
  };
};

type PaymentSession = {
  clientSecret: string;
  paymentIntentId?: string;
  provider?: string;
  publishableKey: string;
};

const getString = (value: unknown, fallback = "") => {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value);
};

const parseStoredSubscription = (value: string | null): StoredSubscription => {
  if (!value) return {};

  try {
    const parsed: unknown = JSON.parse(value);

    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as StoredSubscription)
      : {};
  } catch {
    return {};
  }
};

const getStoredSubscription = () => {
  return parseStoredSubscription(
    sessionStorage.getItem(PACKAGE_SUBSCRIPTION_STORAGE_KEY) ||
      localStorage.getItem(PACKAGE_SUBSCRIPTION_STORAGE_KEY),
  );
};

const persistStoredSubscription = (value: StoredSubscription) => {
  const serialized = JSON.stringify(value);

  sessionStorage.setItem(PACKAGE_SUBSCRIPTION_STORAGE_KEY, serialized);
  localStorage.setItem(PACKAGE_SUBSCRIPTION_STORAGE_KEY, serialized);
};

const clearStoredSubscription = () => {
  sessionStorage.removeItem(PACKAGE_SUBSCRIPTION_STORAGE_KEY);
  localStorage.removeItem(PACKAGE_SUBSCRIPTION_STORAGE_KEY);
};

const normalizeResponse = (value: unknown) => {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
};

const getPaymentSession = (value: unknown): PaymentSession | null => {
  const record = normalizeResponse(value);
  const data = normalizeResponse(record.data);
  const transaction = normalizeResponse(data.transaction);
  const providerData = normalizeResponse(transaction.providerData);
  const paymentSession = normalizeResponse(
    record.paymentSession || data.paymentSession || providerData,
  );
  const clientSecret = getString(paymentSession.clientSecret);
  const publishableKey = getString(paymentSession.publishableKey);

  if (!clientSecret || !publishableKey) return null;

  return {
    clientSecret,
    paymentIntentId: getString(paymentSession.paymentIntentId),
    provider: getString(paymentSession.provider),
    publishableKey,
  };
};

const buildPublishedFormData = (
  storedData: StoredSubscription,
): PublishedFormSummary => {
  return {
    branch: {
      name: storedData.formData?.branch?.name,
    },
    restaurant: {
      name: storedData.formData?.restaurant?.name,
    },
    tenant: {
      name: storedData.formData?.tenant?.name,
    },
    user: {
      email:
        storedData.formData?.user?.email ||
        getString(storedData.registration?.email) ||
        getString(storedData.registration?.user?.email),
    },
  };
};

export default function PackagePaymentPage() {
  const t = useTranslations("packagePayment");
  const [storedData, setStoredData] = useState<StoredSubscription>({});
  const [token, setToken] = useState("");
  const [otp, setOtp] = useState("");
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendOtpLoading, setResendOtpLoading] = useState(false);
  const [verified, setVerified] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentSession, setPaymentSession] = useState<PaymentSession | null>(
    null,
  );
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const nextStoredData = getStoredSubscription();
      setStoredData(nextStoredData);
      setToken(
        localStorage.getItem(TENANT_SIGNUP_TOKEN_STORAGE_KEY) ||
          getString(nextStoredData.auth?.accessToken),
      );
      setVerified(nextStoredData.emailVerified === true);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!verified || !paymentConfirmed) return;
    localStorage.removeItem(TENANT_SIGNUP_TOKEN_STORAGE_KEY);
    clearStoredSubscription();
    setToken("");
  }, [paymentConfirmed, verified]);

  const plan = storedData.subscription?.plan;
  const amount = Number(plan?.planPrice);
  const formattedAmount = useMemo(() => {
    if (!Number.isFinite(amount)) return getString(plan?.planPrice, t("pending"));

    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: getString(plan?.currency, "PKR"),
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  }, [amount, plan?.currency, plan?.planPrice]);
  const cleanedOtp = useMemo(() => otp.replace(/\D/g, "").slice(0, 6), [otp]);
  const canVerifyOtp = Boolean(token) && cleanedOtp.length === 6;
  const subscriptionId = getString(storedData.subscription?.id);
  const ownerEmail =
    storedData.formData?.user?.email ||
    getString(storedData.registration?.email) ||
    getString(storedData.registration?.user?.email);
  const restaurantId =
    getString(storedData.registration?.restaurantId) ||
    getString(storedData.registration?.restaurant?.id) ||
    getString(storedData.registration?.restaurant?.restaurantId);
  const paymentPublishableKey = paymentSession?.publishableKey || "";
  const stripePromise = useMemo(
    () => (paymentPublishableKey ? loadStripe(paymentPublishableKey) : null),
    [paymentPublishableKey],
  );

  const createSubscriptionPaymentAttempt = async () => {
    if (!subscriptionId) {
      toast.error(t("errors.missingSubscription"));
      return;
    }

    if (!token) {
      toast.error(t("errors.missingSession"));
      return;
    }

    setPaymentLoading(true);

    try {
      const response = await fetch(
        `${API_BASE_URL}/v1/payments/subscriptions/${subscriptionId}/attempts`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            currency: getString(plan?.currency) || undefined,
            note: t("initialNote"),
          }),
        },
      );
      const payload: unknown = await response.json();
      const responseData = normalizeResponse(payload);

      if (!response.ok) {
        throw new Error(
          getString(
            responseData.message,
            t("errors.startFailed"),
          ),
        );
      }

      const nextPaymentSession = getPaymentSession(payload);

      if (!nextPaymentSession) {
        throw new Error(t("errors.stripeSessionMissing"));
      }

      setPaymentSession(nextPaymentSession);
      toast.success(t("toasts.formReady"));
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("errors.startFailed"),
      );
    } finally {
      setPaymentLoading(false);
    }
  };

  const verifyEmail = async () => {
    if (!token) {
      toast.error(t("errors.missingToken"));
      return;
    }

    if (cleanedOtp.length !== 6) {
      toast.error(t("errors.invalidOtp"));
      return;
    }

    setOtpLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/v1/auth/verify-email`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ otp: cleanedOtp }),
      });
      const payload: unknown = await response.json();
      const responseData = normalizeResponse(payload);

      if (!response.ok) {
        throw new Error(
          getString(responseData.message, t("errors.otpVerificationFailed")),
        );
      }

      const nextStoredData = {
        ...storedData,
        emailVerified: true,
      };
      persistStoredSubscription(nextStoredData);
      setStoredData(nextStoredData);
      setVerified(true);
      setOtp("");
      toast.success(t("toasts.emailVerified"));
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : t("errors.otpVerificationFailed"),
      );
    } finally {
      setOtpLoading(false);
    }
  };

  const resendVerificationOtp = async () => {
    if (!ownerEmail) {
      toast.error(
        t("errors.ownerEmailMissing"),
      );
      return;
    }

    setResendOtpLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/v1/auth/resend-otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: ownerEmail,
          ...(restaurantId ? { restaurantId } : {}),
          purpose: "VERIFICATION",
        }),
      });
      const payload: unknown = await response.json();
      const responseData = normalizeResponse(payload);

      if (!response.ok) {
        throw new Error(
          getString(responseData.message, t("errors.resendFailed")),
        );
      }

      toast.success(
        getString(responseData.message, t("toasts.otpSent")),
      );
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : t("errors.resendFailed"),
      );
    } finally {
      setResendOtpLoading(false);
    }
  };

  const publishedFormData = useMemo(
    () => buildPublishedFormData(storedData),
    [storedData],
  );
  const publishedData = storedData.registration || null;

  if (verified) {
    return (
      <main className="min-h-screen bg-slate-50">
        <section className="px-4 pt-10 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl rounded-3xl border border-green-100 bg-green-50 p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 shrink-0 text-green-700"
                  size={22}
                />
                <div>
                  <p className="text-base font-semibold text-green-950">
                    {t("verified.title")}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-green-800">
                    {t("verified.description")}
                  </p>
                </div>
              </div>

              <Link href="/contact" className="w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full rounded-xl border-green-200 bg-white px-5 text-green-800 hover:bg-green-100 sm:w-auto"
                >
                  {t("contactSupport")}
                </Button>
              </Link>
            </div>
          </div>
        </section>

        <section className="px-4 pt-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <SubscriptionPaymentSection
              canStartPayment={Boolean(token && subscriptionId)}
              formattedAmount={formattedAmount}
              loading={paymentLoading}
              onStartPayment={createSubscriptionPaymentAttempt}
              paymentConfirmed={paymentConfirmed}
              paymentSession={paymentSession}
              setPaymentConfirmed={setPaymentConfirmed}
              stripePromise={stripePromise}
            />
          </div>
        </section>

        <StorePublished
          formData={publishedFormData}
          publishedData={publishedData}
          variant="pendingApproval"
        />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">
                <CreditCard size={18} />
                {t("status.badge")}
              </div>
              <h1 className="text-2xl font-semibold text-slate-950 sm:text-3xl">
                {t("status.title")}
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
                {t("status.description")}
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t("labels.plan")}
              </p>
              <p className="mt-2 text-lg font-semibold text-slate-950">
                {getString(plan?.name, t("labels.selectedPlan"))}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {getString(plan?.billingModel, "PLAN")} ·{" "}
                {getString(plan?.billingInterval, "MONTHLY")}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t("labels.amount")}
              </p>
              <p className="mt-2 text-lg font-semibold text-slate-950">
                {formattedAmount}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {t("labels.paymentStatus")} {" "}
                {getString(storedData.subscription?.paymentStatus, "PENDING")}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t("labels.subscriptionId")}
              </p>
              <p className="mt-2 break-all text-sm font-semibold text-slate-950">
                {getString(storedData.subscription?.id, t("labels.notAvailable"))}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t("labels.tenantId")}
              </p>
              <p className="mt-2 break-all text-sm font-semibold text-slate-950">
                {getString(storedData.registration?.tenantId, t("labels.notAvailable"))}
              </p>
            </div>
          </div>

          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex gap-3">
              <FileText className="mt-0.5 shrink-0 text-amber-700" size={20} />
              <div>
                <h2 className="text-sm font-semibold text-amber-950">
                  {t("verification.title")}
                </h2>
                <p className="mt-1 text-sm leading-6 text-amber-800">
                  {t("verification.description")}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
                  <Mail size={20} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-950">
                    {t("verification.emailTitle")}
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {t("verification.emailDescription")}
                  </p>
                  {ownerEmail ? (
                    <p className="mt-2 text-xs font-semibold text-slate-500">
                      {t("verification.sentTo", { email: ownerEmail })}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex w-full flex-col gap-3 sm:flex-row lg:max-w-md">
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder={t("verification.placeholder")}
                  value={cleanedOtp}
                  onChange={(event) =>
                    setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && canVerifyOtp && !otpLoading) {
                      verifyEmail();
                    }
                  }}
                  disabled={verified}
                  className="h-11 text-center font-semibold tracking-[0.3em]"
                />
                <Button
                  type="button"
                  onClick={verifyEmail}
                  disabled={
                    !canVerifyOtp || otpLoading || resendOtpLoading || verified
                  }
                  className="h-11 shrink-0 rounded-xl px-5"
                >
                  {verified
                    ? t("verification.verified")
                    : otpLoading
                      ? t("verification.verifying")
                      : t("verification.verify")}
                </Button>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={resendVerificationOtp}
                disabled={
                  resendOtpLoading || otpLoading || verified || !ownerEmail
                }
                className="h-10 rounded-xl px-4"
              >
                {resendOtpLoading ? t("verification.sending") : t("verification.resend")}
              </Button>
            </div>

            {!token && !verified ? (
              <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                {t("verification.sessionMissing")}
              </p>
            ) : null}
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <Link href="/contact" className="w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl px-5 sm:w-auto"
              >
                {t("invoiceSupport")}
              </Button>
            </Link>
          </div>

          <div className="mt-8 flex items-start gap-3 rounded-2xl border border-green-100 bg-green-50 p-5">
            <Clock3 className="mt-0.5 shrink-0 text-green-700" size={20} />
            <p className="text-sm leading-6 text-green-800">
              {t("createdSummary")}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

type SubscriptionPaymentSectionProps = {
  canStartPayment: boolean;
  formattedAmount: string;
  loading: boolean;
  onStartPayment: () => void;
  paymentConfirmed: boolean;
  paymentSession: PaymentSession | null;
  setPaymentConfirmed: (confirmed: boolean) => void;
  stripePromise: ReturnType<typeof loadStripe> | null;
};

function SubscriptionPaymentSection({
  canStartPayment,
  formattedAmount,
  loading,
  onStartPayment,
  paymentConfirmed,
  paymentSession,
  setPaymentConfirmed,
  stripePromise,
}: SubscriptionPaymentSectionProps) {
  const t = useTranslations("packagePayment");

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-950">
            {t("online.title")}
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            {t("online.description", { amount: formattedAmount })}
          </p>
        </div>

        <Button
          type="button"
          onClick={onStartPayment}
          disabled={!canStartPayment || loading || Boolean(paymentSession)}
          className="h-11 shrink-0 rounded-xl px-5"
        >
          {loading
            ? t("online.preparing")
            : paymentSession
              ? t("online.ready")
              : t("online.start")}
        </Button>
      </div>

      {!canStartPayment && !paymentConfirmed ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
          {t("online.sessionMissing")}
        </p>
      ) : null}

      {paymentSession && stripePromise ? (
        <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4">
          <Elements
            stripe={stripePromise}
            options={{ clientSecret: paymentSession.clientSecret }}
          >
            <SubscriptionPaymentForm
              paymentConfirmed={paymentConfirmed}
              setPaymentConfirmed={setPaymentConfirmed}
            />
          </Elements>
        </div>
      ) : null}
    </div>
  );
}

function SubscriptionPaymentForm({
  paymentConfirmed,
  setPaymentConfirmed,
}: {
  paymentConfirmed: boolean;
  setPaymentConfirmed: (confirmed: boolean) => void;
}) {
  const t = useTranslations("packagePayment");
  const stripe = useStripe();
  const elements = useElements();
  const [confirming, setConfirming] = useState(false);

  const submitPayment = async () => {
    if (!stripe || !elements) {
      toast.error(t("errors.paymentFormLoading"));
      return;
    }

    setConfirming(true);

    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
      });

      if (error) {
        throw new Error(error.message || t("errors.paymentNotConfirmed"));
      }

      if (
        paymentIntent?.status === "succeeded" ||
        paymentIntent?.status === "processing"
      ) {
        setPaymentConfirmed(true);
        toast.success(
          paymentIntent.status === "succeeded"
            ? t("toasts.paymentReceived")
            : t("toasts.paymentProcessing"),
        );
        return;
      }

      toast.info(
        t("toasts.confirmationPending"),
      );
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : t("errors.confirmationFailed"),
      );
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-4">
      {paymentConfirmed ? (
        <div className="rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
          {t("online.received")}
        </div>
      ) : (
        <>
          <PaymentElement />
          <Button
            type="button"
            onClick={submitPayment}
            disabled={!stripe || !elements || confirming}
            className="h-11 rounded-xl px-5"
          >
            {confirming ? t("online.confirming") : t("online.confirm")}
          </Button>
        </>
      )}
    </div>
  );
}
