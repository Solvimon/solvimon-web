<script setup lang="ts">
import {
    Button,
    ErrorNotification,
    formatAmount,
    Typography,
    useIntl,
    useTimePeriod,
} from '@solvimon/solvimon-ui';
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue';
import type { Amount, CountryCode } from '@solvimon/solvimon-types';
import type { CheckoutProps } from './Checkout.types';
import type { CheckoutPromotionCode, CheckoutSource } from './Checkout.source.types';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import type { ExpressBillingInformation } from '@/components/payments/ExpressPaymentMethod/ExpressPaymentMethod.types';
import type { PaymentAuthorizationContext } from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.types';
import CheckoutForm from '@/components/customer/CheckoutForm/CheckoutForm.vue';
import CheckoutTitle from '@/components/checkout/CheckoutTitle.vue';
import TaxIDCheckNotice from '@/components/customer/CheckoutForm/TaxIDCheckNotice.vue';
import { isInvoiceUsageBased, splitInvoiceByRecurrence } from '@/utils/invoice';
import SubscriptionPaymentCompletedCard from '@/components/payments/SubscriptionPaymentCompletedCard/SubscriptionPaymentCompletedCard.vue';
import OrderSummary from '@/components/subscriptions/OrderSummary.vue';
import MarkdownText from '@/components/shared/MarkdownText/MarkdownText.vue';
import EmptyStatePlaceholder from '@/components/checkout/EmptyStatePlaceholder.vue';
import CheckoutNotAvailable from '@/components/checkout/CheckoutNotAvailable.vue';
import Skeleton from '@/components/shared/Skeleton.vue';
import ExpressPaymentMethods from '@/components/payments/ExpressPaymentMethods/ExpressPaymentMethods.vue';
import { useLogger } from '@/components/providers';
import { useExperimentalFeature } from '@/components/providers/ExperimentalFeatureProvider/composables/useExperimentalFeature';
import {
    isSubscriptionWithAddonProducts,
    isSubscriptionWithEnabledPricings,
} from '@/utils/enabledPricings';
import {
    getFirstPricingPlanScheduleOfType,
    getPricingItemConfigMetaById,
} from '@/utils/pricingPlanSchedule';
import { getModelTypesFromScheduleInfo } from '@/utils/pricing';
import { getUsagePriceGroups } from '@/components/subscriptions/OrderSummaryUsage.lib';
import { ContentWithAsideLayout } from '@/layouts';
import { useViewport } from '@/composables/useViewport';
import { usePaymentFormHold } from '@/composables/usePaymentFormHold';
import PromotionCodeSection from '@/components/checkout/PromotionCodeSection.vue';
import {
    getFallbackTrialAndSubscriptionStartAndEndDates,
    getSubscriptionName,
} from '@/utils/subscription';
import SecurePaymentsKPI from '@/components/payments/SecurePaymentsKPI/SecurePaymentsKPI.vue';
import { safeUrlRedirect } from '@/utils/url';
import { isCountryCode } from '@/utils/countryCode';

const PaymentIntegrationForm = defineAsyncComponent(
    () => import('@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.vue'),
);

/**
 * Loaded on demand, like the payment form above. It renders behind a subscription that has yet to
 * arrive, so importing it eagerly only bought the checkout weight it had to carry before it could
 * show anything.
 *
 * Its two neighbours behind the same kind of condition — the completed card and the unavailable
 * notice — were measured and left alone: together they came to under 320 bytes, which does not pay
 * for a request of their own.
 */
/** Only a flow that ships has addresses to show, so its fields stay out of every other checkout. */
const CheckoutShippingAddresses = defineAsyncComponent(
    () => import('@/components/checkout/CheckoutShippingAddresses.vue'),
);

const PlanCustomizationEditor = defineAsyncComponent(
    () => import('@/components/subscriptions/PlanCustomizationForm/PlanCustomizationEditor.vue'),
);

// `avatar` is the branding emblem, which the entry passes on; it is not a host option.
const props = defineProps<CheckoutProps & { source: CheckoutSource; avatar?: string }>();

const paymentIntegrationFormRef = ref();

const logger = useLogger();
const intl = useIntl();
const { $t, locale } = intl;
const { formatTimePeriod } = useTimePeriod();
const { isMobileViewport } = useViewport();

// Trimmed so a note of only whitespace renders nothing rather than an empty gap in the column.
const termsAndConditions = computed(() => props.source.note.value?.trim() || undefined);

const {
    validatedEmail,
    validatedCountry,
    subscription,
    orderMeterValues,
    quantityAddonConfigIds,
    isInvoicePreviewPending,
    isInvoicePreviewStale,
    isInvoicePreviewFailed,
    hasSubscriptionLoadFailed,
    settleInvoicePreview,
    checkoutForm,
    customerForms,
    planCustomizations,
    invoicePreview,
    invoicePreviewByBillingPeriod,
    trialInvoicePreview,
    trialPeriod,
    payment,
    pricingCurrency,
    isPaid,
    amount,
    recurringAmount,
    hasOneOffCharges,
    loadInvoicePreview,
    changeBillingPeriod,
    saveFormStateForRedirect,
    clearSavedFormState,
    successUrl: successRedirectUrl,
    cancelUrl,
    isShippingAddressRequired,
} = props.source;

// `solvimon-ready`, sent once, when the checkout's content has loaded — its subscription and first
// price — whether the customer can pay yet, has paid already or has nothing to pay with. Later
// reloads, and a payment form set up again, do not send it again.
const { dispatch, componentName } = useHostEvent();
let isReadySent = false;
watch(
    () => Boolean(subscription.value && invoicePreview.value),
    (isLoaded) => {
        if (!isLoaded || isReadySent) return;
        isReadySent = true;
        dispatch('solvimon-ready', undefined);
    },
    { immediate: true },
);

const paymentMethodOptions = computed(() => payment?.paymentMethodOptions.value ?? []);
const isPaymentMethodsPending = computed(() => payment?.isPaymentMethodsPending.value ?? false);
const hasPaymentMethodOptionsError = computed(
    () => payment?.hasPaymentMethodOptionsError.value ?? false,
);
const authorizationContext = computed(() => payment?.authorizationContext.value);
const retryPaymentMethodOptions = () => payment?.retryPaymentMethodOptions();
const onExpressBillingInformationChange = payment?.updateInvoicePreviewOnBillingInformationChange;
// A flow with several customers knows whose country the payment is for; its form 0 may be another's.
const paymentCountryCode = computed(() =>
    payment?.countryCode ? payment.countryCode.value : checkoutForm.form.value.country,
);
const canPay = computed(() => !!payment && (props.source.canPay?.value ?? true));

const experimentalFeatures = useExperimentalFeature();
const isExpressCheckoutEnabled = computed(
    () => !!experimentalFeatures?.value?.['express-checkout'],
);

const isPaymentPending = ref(false);
/**
 * The gateway has the payment. A session goes on waiting from here — it polls for its completion —
 * so the hold outlives the payment, and what the form shows by then is a confirmation, not fields.
 * Never unset: the session either completes, redirects, or ends on its own processing screen.
 */
const isPaymentThrough = ref(false);
const { isFormHeld, isFormOutOfReach, handleActionRequired, handleSubmitting } = usePaymentFormHold(
    isPaymentPending,
    isPaymentThrough,
);

const validatedForms = computed(
    () => customerForms?.value.map(({ form }) => form) ?? [checkoutForm],
);

/** A VAT number is on its way to the check, so the pay button it holds up says it is working. */
const isTaxIdCheckPending = computed(() =>
    validatedForms.value.some((form) => form.taxIdCheck.isTaxIDCheckPending.value),
);

/** What a VAT number check says, for every form it holds the payment back for. */
const blockingTaxIdStatuses = computed(() =>
    validatedForms.value
        .map((form) => form.taxIdCheck.blockingTaxIdStatus.value)
        .filter((status) => status !== undefined),
);

/**
 * The VAT numbers in the forms, checked before anything else. Where the platform requires a valid
 * tax id, the payment waits for a check that says the number is valid: a rejected number and one
 * the check could not answer for both hold it back, and are said by the pay button. A number the
 * customer changed after checking it is checked again here, before anything is authorized.
 *
 * A number the form's own rule already rejects is not sent. The check has nothing to say about a
 * number that is not one, and its answer — no answer, in VIES's terms — would stand in front of
 * the field error that does say what is wrong.
 */
const validateTaxIds = async (): Promise<boolean> => {
    const held = await Promise.all(
        validatedForms.value.map(async (form) =>
            form.validation.value.companyVatNumber?.$invalid
                ? false
                : form.taxIdCheck.isBlockingOutcome(await form.taxIdCheck.settleTaxIDCheck()),
        ),
    );
    return held.every((isHeld) => !isHeld);
};

/** Validates every form, so each one shows what it misses. */
const validateForms = async (): Promise<boolean> => {
    if (!(await validateTaxIds())) return false;

    await Promise.all(validatedForms.value.map((form) => form.validation.value.$validate()));
    return validatedForms.value.every((form) => !form.validation.value.$invalid);
};

const handleSubmit = async () => {
    const isValid = await validateForms();

    // Without a mounted form nothing would ever answer the submit and end the pending state.
    if (!isValid || !paymentIntegrationFormRef.value) {
        return;
    }

    handlePaymentSubmitting();
    paymentIntegrationFormRef.value.submit();
};

/** Also reached when the form submits on its own, so it may redirect away just the same. */
const handlePaymentSubmitting = () => {
    isPaymentPending.value = true;
    paymentErrorMessage.value = null;
    handleSubmitting();
    saveFormStateForRedirect?.();
};

/**
 * A wallet payment goes through a sheet mounted beside the payment form, not through it, so only
 * this screen sees both. The forms take a payment without being asked — an Enter in a card field,
 * a wallet button of their own — so they are told to hold off until the sheet's payment is over.
 */
const isExpressPaymentPending = ref(false);

// No form state is saved for a redirect: the sheet pays where it stands, and a 3DS step it cannot
// carry out is reported as a failure, so there is no return to restore the customer's details for.
const handleExpressPaymentSubmitting = () => {
    isExpressPaymentPending.value = true;
    isPaymentPending.value = true;
    paymentErrorMessage.value = null;
};

const paymentErrorMessage = ref<string | null>(null);

const priceChangedMessage = () =>
    $t({
        defaultMessage: 'The price changed with your last edit. Check it and pay again.',
        id: 'checkout.price_changed',
        description:
            'Shown when a payment is held back because the customer changed the order while it waited for the price',
    });

// Both kinds reach this: the card form reports the SDK's own `Error`, an express sheet a plain
// one. Only the message is read, so the handler asks for no more than that.
/** The gateway would not submit. It shows the customer what is missing, so nothing is said here. */
const handlePaymentNotSubmitted = () => {
    isPaymentPending.value = false;
    isExpressPaymentPending.value = false;
    paymentOrder.value = undefined;
    clearSavedFormState?.();
};

/** The payment may still go through, so paying again could charge the customer twice. */
const isPaymentUnconfirmed = ref(false);

const handlePaymentFailed = (error?: {
    message?: string;
    code?: string;
    error?: unknown;
    apiError?: unknown;
}) => {
    const recovery = payment?.recoverPaymentFailure?.(error);
    isPaymentPending.value = false;
    isExpressPaymentPending.value = false;
    paymentOrder.value = undefined;
    clearSavedFormState?.();

    if (error?.code === 'PAYMENT_OUTCOME_UNCONFIRMED') {
        isPaymentUnconfirmed.value = true;
        return;
    }

    if (recovery === 'PRICE_CHANGED') {
        paymentErrorMessage.value = priceChangedMessage();
        return;
    }

    // The card form shows its own failure inside the drop-in; an express sheet closes with nothing
    // on screen unless the checkout says something itself.
    paymentErrorMessage.value =
        error?.message ??
        $t({
            defaultMessage: 'The payment did not go through. Please try again.',
            id: 'checkout.payment_failed',
            description: 'Error shown when a payment the customer started did not complete',
        });
};

/** The sheet closes with nothing on screen, so an unconfirmed outcome is explained here. */
const handleExpressPaymentFailed = (error?: { message?: string; code?: string }) => {
    // A sheet turned down while a card payment is on its way says nothing about that payment, and
    // acting on it would work the pay button and the forms again while the money is still moving.
    if (isPaymentPending.value && !isExpressPaymentPending.value) return;

    handlePaymentFailed(error);

    if (error?.code === 'PAYMENT_OUTCOME_UNCONFIRMED') {
        paymentErrorMessage.value = $t({
            defaultMessage:
                'Your payment could not be confirmed yet and may still go through, so please do not pay again.',
            id: 'checkout.payment_unconfirmed',
            description:
                'Shown when it is not yet known whether an express payment the customer made went through',
        });
    }
};

/**
 * The amount and the order a card payment is sent for, fixed once its price has settled: the form
 * reads them when the gateway hands its token back, and the order stays locked until then, so the
 * two always come from the same moment.
 */
const paymentOrder = ref<{ amount: Amount; context: PaymentAuthorizationContext | undefined }>();
const orderLockAttrs = computed(() => (paymentOrder.value ? { inert: true } : {}));

// Every way to pay comes through here (the button, Enter in a card field, an express sheet), so
// none of them authorizes an amount the preview is about to replace.
const handleValidateOnSubmit = async () => {
    if (!(await validateForms())) return false;

    const settlement = await settleInvoicePreview();
    if (settlement === 'CHANGED') {
        paymentErrorMessage.value = priceChangedMessage();
        return false;
    }
    if (settlement === 'FAILED') {
        paymentErrorMessage.value = $t({
            defaultMessage: 'The price could not be brought up to date. Please try again.',
            id: 'checkout.price_not_settled',
            description:
                'Error shown when a payment is held back because the price of the latest changes could not be loaded',
        });
        return false;
    }
    if (!canPay.value) return false;

    if (amount.value) {
        paymentOrder.value = { amount: amount.value, context: authorizationContext.value };
        await nextTick();
    }
    return true;
};

/**
 * The wallet sheet sits outside the held payment form, so a payment already on its way does not
 * stop the customer opening it. It is turned down here instead: the sheet closes with its own
 * error and the record of the payment in flight is untouched, where holding the sheet off by
 * failing it afterwards would have released that record.
 */
const handleExpressValidateOnSubmit = async () => {
    if (isPaymentPending.value) return false;

    const isValid = await handleValidateOnSubmit();

    // Asked again: a payment can have started while the forms were checked and the price settled,
    // and the lock the check takes on the order is let go with it.
    if (isValid && isPaymentPending.value) {
        paymentOrder.value = undefined;
        return false;
    }
    return isValid;
};

const hasTrialPeriod = computed(() => !!trialInvoicePreview.value);

const chargedSchedules = computed(
    () =>
        props.source.chargedSchedules?.value ?? [
            {
                scheduleInfo: scheduleInfo.value,
                enabledPricingIds: checkoutForm.form.value.enabledPricingIds,
                billingPeriod: subscription.value?.billing_period,
            },
        ],
);

const planModelTypes = computed(
    () =>
        new Set(
            chargedSchedules.value.flatMap((charged) => [
                ...getModelTypesFromScheduleInfo(charged.scheduleInfo, {
                    enabledPricingIds: charged.enabledPricingIds,
                }),
            ]),
        ),
);

const usagePriceGroups = computed(() =>
    chargedSchedules.value.flatMap((charged) =>
        getUsagePriceGroups({
            ...charged,
            currency: pricingCurrency.value,
            intl,
        }),
    ),
);

const hasRecurringPricing = computed(() =>
    [...planModelTypes.value].some((modelType) => modelType !== 'ONE_OFF'),
);

const hasUsagePricing = computed(() => planModelTypes.value.has('USAGE_BASED'));

// Asked of the plan: usage puts no line on an invoice until some is reported, and at checkout
// none has been, for anybody. The invoice still answers for a plan this cannot read through.
const isUsageBased = computed(
    () =>
        hasUsagePricing.value ||
        usagePriceGroups.value.length > 0 ||
        (invoicePreview.value ? isInvoiceUsageBased(invoicePreview.value) : false),
);

/**
 * The invoice total stands in where the two could not be told apart. It overstates — it still
 * holds the one-off — but a mandate for more than will be charged is the safer of the two errors,
 * and leaving a subscription without one is not an option. Reported, since nothing on screen says
 * the figure is a stand-in.
 */
const mandateRecurringAmount = computed(
    () => recurringAmount.value ?? invoicePreview.value?.tax_summary.total_amount,
);

watch(
    () => hasOneOffCharges.value && !recurringAmount.value && !!invoicePreview.value,
    (isStandingIn) => {
        if (isStandingIn) {
            logger.warn(
                'RECURRING_AMOUNT_UNRESOLVED',
                'Could not tell the recurring part of the invoice from the one-off part; the mandate states the invoice total',
                {
                    flow: 'CHECKOUT',
                    unattributedGroupTypes: invoicePreview.value
                        ? splitInvoiceByRecurrence(invoicePreview.value).unattributedGroupTypes
                        : [],
                },
            );
        }
    },
);

// Not just "the recurring amount is not zero": a usage-billed plan renews at zero on its first
// invoice and renews all the same, and dropping its mandate would be the worse of the two bugs.
const hasRecurringCharge = computed(
    () =>
        hasRecurringPricing.value ||
        (!!mandateRecurringAmount.value && Number(mandateRecurringAmount.value.quantity) !== 0),
);

const titleRecurringAmount = computed(() =>
    hasOneOffCharges.value ? recurringAmount.value : undefined,
);

const isBillingInformationMandatoryIn = (country: CountryCode | undefined) =>
    !!country && ['US', 'CA'].includes(country);

const isBillingInformationMandatory = computed(() =>
    isBillingInformationMandatoryIn(checkoutForm.form.value.country),
);

const enabledPricingIdsModel = computed({
    get: () => checkoutForm.form.value.enabledPricingIds ?? [],
    set: (value) => {
        checkoutForm.form.value.enabledPricingIds = value;
    },
});

// Pick the DEFAULT schedule once so all lookups use the same schedule.
const scheduleInfo = computed(() =>
    subscription.value
        ? getFirstPricingPlanScheduleOfType({
              pricingPlanScheduleInfos: subscription.value.pricing_plan_schedule_infos,
              type: 'DEFAULT',
          })
        : undefined,
);

// Filter seat/units configs by the selected currency + billing period.
const configIdsForSelection = computed(() => {
    if (!scheduleInfo.value || !subscription.value) {
        return new Set<string>();
    }

    const pricingItemConfigById = getPricingItemConfigMetaById({
        pricingPlanScheduleInfo: scheduleInfo.value,
    });
    const targetCurrency = pricingCurrency.value;
    const targetPeriod = subscription.value.billing_period;
    const ids = new Set<string>();

    pricingItemConfigById.forEach((configMeta, id) => {
        if (targetCurrency && configMeta.currency !== targetCurrency) {
            return;
        }
        if (
            targetPeriod &&
            configMeta.billingPeriod &&
            (configMeta.billingPeriod.type !== targetPeriod.type ||
                configMeta.billingPeriod.value !== targetPeriod.value)
        ) {
            return;
        }
        ids.add(id);
    });

    return ids;
});

// Only expose values that match the active currency + billing period, but keep all values in state.
const meterValuesModel = (key: 'seatsValues' | 'unitsValues') =>
    computed({
        get: () => {
            const all = checkoutForm.form.value[key] ?? [];
            const ids = configIdsForSelection.value;
            if (!ids.size) {
                return all;
            }
            return all.filter(({ pricing_item_config_id }) => ids.has(pricing_item_config_id));
        },
        set: (value) => {
            const current = checkoutForm.form.value[key] ?? [];
            const ids = configIdsForSelection.value;
            if (!ids.size) {
                checkoutForm.form.value[key] = value;
                return;
            }

            // An add-on's values are only ever for what is on offer, so its others are dropped.
            const filtered = current.filter(
                ({ pricing_item_config_id }) =>
                    !ids.has(pricing_item_config_id) &&
                    !quantityAddonConfigIds?.value.has(pricing_item_config_id),
            );
            checkoutForm.form.value[key] = filtered.concat(value);
        },
    });
const seatsValuesModel = meterValuesModel('seatsValues');
const unitsValuesModel = meterValuesModel('unitsValues');

const agreementBillingPeriod = computed(() =>
    formatTimePeriod(invoicePreview.value?.billing_period ?? { type: 'MONTH', value: 1 }, {
        short: true,
        singular: true,
        hideValueForExactPeriods: true,
    }),
);

const agreement = computed(() => {
    if (trialInvoicePreview.value) {
        return $t(
            {
                defaultMessage:
                    '{discounted_amount} for {trial_period}, then {subscription_amount}/{billing_period} until canceled, starting {start_date, date, ::MMMMd}.',
                id: 'checkout.agreement.trial',
                description: 'The agreement for the trial period',
            },
            {
                discounted_amount:
                    Number(trialInvoicePreview.value.tax_summary.total_amount.quantity) === 0
                        ? $t({
                              defaultMessage: 'Free',
                              id: 'checkout.agreement.trial.free',
                              description: 'The free amount for the trial period',
                          })
                        : formatAmount(trialInvoicePreview.value.tax_summary.total_amount),
                trial_period: formatTimePeriod(trialPeriod.value!, { short: true }),
                subscription_amount: formatAmount(
                    mandateRecurringAmount.value ?? {
                        quantity: '0.00',
                        currency: trialInvoicePreview.value.tax_summary.total_amount.currency,
                    },
                ),
                billing_period: agreementBillingPeriod.value,
                // @ts-expect-error formatjs does not support this type yet
                start_date: new Date(subscriptionStartDate.value),
            },
        );
    }

    if (hasOneOffCharges.value && recurringAmount.value) {
        const dueToday = formatAmount(
            invoicePreview.value?.tax_summary.total_amount ?? {
                quantity: '0.00',
                currency: recurringAmount.value.currency,
            },
        );

        if (!hasRecurringCharge.value) {
            return $t(
                {
                    defaultMessage: '{due_today} today. One-time purchase.',
                    id: 'checkout.agreement.one_off',
                    description:
                        'The agreement for an order that is charged once and does not renew',
                },
                { due_today: dueToday },
            );
        }

        if (hasUsagePricing.value && Number(recurringAmount.value.quantity) === 0) {
            return $t(
                {
                    defaultMessage:
                        '{due_today} today, then usage billed every {billing_period} until canceled.',
                    id: 'checkout.agreement.usage_with_one_off',
                    description:
                        'The agreement for a usage-based subscription whose first invoice also charges something only once',
                },
                {
                    due_today: dueToday,
                    billing_period: agreementBillingPeriod.value,
                },
            );
        }

        return $t(
            {
                defaultMessage:
                    '{due_today} today, then {subscription_amount}/{billing_period} until canceled, starting {start_date, date, long}.',
                id: 'checkout.agreement.subscription_with_one_off',
                description:
                    'The agreement for a subscription whose first invoice also charges something only once',
            },
            {
                due_today: dueToday,
                subscription_amount: formatAmount(recurringAmount.value),
                billing_period: agreementBillingPeriod.value,
                // @ts-expect-error formatjs does not support this type yet
                start_date: new Date(subscriptionStartDate.value),
            },
        );
    }

    return $t(
        {
            defaultMessage:
                '{subscription_amount}/{billing_period} until canceled, starting {start_date, date, long}.',
            id: 'checkout.agreement.subscription',
            description: 'The agreement for the subscription',
        },
        {
            subscription_amount: mandateRecurringAmount.value
                ? formatAmount(mandateRecurringAmount.value)
                : '',
            billing_period: agreementBillingPeriod.value,
            // @ts-expect-error formatjs does not support this type yet
            start_date: new Date(subscriptionStartDate.value),
        },
    );
});

// The invoice's own seller first: a session's billing entity can follow the customer's country.
const sellerName = computed(
    () =>
        invoicePreview.value?.billing_entity?.legal_name ||
        subscription.value?.billing_entity?.legal_name ||
        undefined,
);

const orderSummaryProps = computed(() => ({
    subscriptions: planCustomizations?.value.map((entry) => entry.subscription),
    invoicePreviewByBillingPeriod: invoicePreviewByBillingPeriod.value,
    trialInvoice: trialInvoicePreview.value,
    enabledPricingIds: enabledPricingIdsModel.value,
    countryCode: checkoutForm.form.value.country,
    avatar: props.avatar,
    isPaid: isPaid.value,
    isUsageBased: isUsageBased.value,
    usagePriceGroups: usagePriceGroups.value,
    isUpdating: isInvoicePreviewPending.value || isInvoicePreviewStale.value,
    invoiceSections: props.source.invoiceSections?.value,
}));

const expressPaymentMethodBillingInformation = computed(() => {
    if (!invoicePreview.value) {
        return undefined;
    }

    const subscriptionName = getSubscriptionName({
        subscription: subscription.value,
        fallback: $t({
            defaultMessage: 'Subscription',
            description: 'The fallback name for when no subscription name can be determined',
            id: 'customer_overview.subscriptions_block.fallback_subscription_name',
        }),
    });

    return {
        description: subscriptionName,
        // Apple asks for a page of the merchant's; the origin the element is on is theirs, where
        // Solvimon's own is not, and a host that has a billing page names it.
        managementURL: props.configuration?.managementUrl || window.location.origin,
        agreement: agreement.value,
        ...(trialInvoicePreview.value &&
            trialPeriod.value && {
                trial: {
                    label: $t({
                        defaultMessage: 'Trial',
                        id: 'checkout.trial.label',
                        description: 'The label of the trial',
                    }),
                    amount: trialInvoicePreview.value.tax_summary.total_amount,
                    startDate: trialStartDate.value ? new Date(trialStartDate.value) : undefined,
                    endDate: trialEndDate.value ? new Date(trialEndDate.value) : undefined,
                },
            }),
        // Left off entirely, so the sheet mandates no charge that is never going to be made.
        ...(hasRecurringCharge.value &&
            mandateRecurringAmount.value && {
                regular: {
                    label: subscriptionName,
                    amount: mandateRecurringAmount.value,
                    startDate: subscriptionStartDate.value
                        ? new Date(subscriptionStartDate.value)
                        : undefined,
                    interval: subscription.value?.billing_period ?? { type: 'MONTH', value: 1 },
                },
            }),
    };
});

const handleUpdateBillingInformation = (billingInformation: ExpressBillingInformation) => {
    const { line1, line2, postal_code, city, state, country, email } = billingInformation;

    checkoutForm.updateInitialState({
        ...(line1 && { addressLine1: line1 }),
        ...(line2 && { addressLine2: line2 }),
        ...(postal_code && { postalCode: postal_code }),
        ...(city && { city }),
        ...(state && { state }),
        ...(email && { email }),
        ...(country && isCountryCode(country) ? { country } : {}),
    });
};

const showCustomerInfoOnTop = computed(() => !(validatedEmail && validatedCountry));

const trialStartDate = computed<Date | undefined>(() => {
    const firstPeriod = trialInvoicePreview.value?.periods?.[0];
    const fallback = fallbackSubscriptionDates.value?.trialStartDate;

    return firstPeriod?.start_at ? new Date(firstPeriod.start_at) : fallback;
});

const fallbackSubscriptionDates = computed(() => {
    return getFallbackTrialAndSubscriptionStartAndEndDates(subscription.value!);
});

const trialEndDate = computed<Date | undefined>(() => {
    const firstPeriod = trialInvoicePreview.value?.periods?.[0];
    const fallback = fallbackSubscriptionDates.value?.trialEndDate;

    return firstPeriod?.end_at ? new Date(firstPeriod.end_at) : fallback;
});

const subscriptionStartDate = computed<Date | undefined>(() => {
    const firstPeriod = invoicePreview.value?.periods?.[0];
    const fallback = fallbackSubscriptionDates.value?.subscriptionStartDate;

    return firstPeriod?.start_at ? new Date(firstPeriod.start_at) : fallback;
});

const showPlanCustomizationEditor = computed(() => {
    // Check if the subscription contains seats values
    if (checkoutForm.form.value.seatsValues && checkoutForm.form.value.seatsValues.length > 0) {
        return true;
    }

    // Check if the subscription contains one-off flat item unit values
    if (checkoutForm.form.value.unitsValues && checkoutForm.form.value.unitsValues.length > 0) {
        return true;
    }

    // Check if the subscription contains pricing groups with selection constraint
    if (subscription.value && isSubscriptionWithEnabledPricings(subscription.value!)) {
        return true;
    }

    if (subscription.value && isSubscriptionWithAddonProducts(subscription.value!)) {
        return true;
    }

    return false;
});

const {
    code: promotionCode,
    isPending: isPromotionCodePending,
    errorMessage: promotionCodeErrorMessage,
    apply: applyPromotionCode,
    remove: removePromotionCode,
} = props.source.promotionCode;
const isPromotionCodeAllowed = computed(() => props.source.promotionCode.isAllowed?.value ?? true);
const setPromotionCode = (code: string | null) => {
    promotionCode.value = code;
};
const setPromotionCodeOf = (
    sectionCode: CheckoutPromotionCode | undefined,
    code: string | null,
) => {
    if (sectionCode) sectionCode.code.value = code;
};

const handleRedirect = () => {
    if (!successRedirectUrl.value) return;
    safeUrlRedirect(successRedirectUrl.value);
};

/**
 * Whether a paid checkout leaves this page, which is what `handlePaymentSuccess` goes on to do.
 * A host that cancels `solvimon-payment-succeeded` takes the flow over and may navigate itself, but
 * that is theirs to announce — all the success card can honestly promise is this screen's redirect.
 */
const isSuccessRedirectCancelled = ref(false);
const redirectsOnSuccess = computed(
    () => !isSuccessRedirectCancelled.value && !!successRedirectUrl.value,
);

const handlePaymentSuccess = () => {
    // The wallet payment is over however this screen goes on: a session still waiting on its
    // completion is held by `isPaymentPending`, which that branch keeps on.
    isExpressPaymentPending.value = false;
    isPaymentThrough.value = true;

    if (payment?.awaitCompletion) {
        isPaymentPending.value = true;
        paymentErrorMessage.value = null;
        payment.awaitCompletion();
        return;
    }

    isPaid.value = true;
    paymentOrder.value = undefined;
    clearSavedFormState?.();
    promotionCodeErrorMessage.value = null;
    paymentErrorMessage.value = null;

    if (
        !dispatch('solvimon-payment-succeeded', {
            componentName,
            subscriptionId: subscription.value?.id,
        })
    ) {
        isSuccessRedirectCancelled.value = true;
        return;
    }

    handleRedirect();
};

// Already logged as INVOICE_PREVIEW_FAILED, and the placeholder stays up while it fails again.
const retryInvoicePreview = () => loadInvoicePreview().catch(() => {});
</script>

<template>
    <CheckoutNotAvailable
        v-if="hasSubscriptionLoadFailed"
        class="sv-checkout sv-root sv-screen sv-checkout--error"
    />
    <ContentWithAsideLayout
        v-else
        class="sv-checkout sv-root sv-screen"
        :class="{ 'sv-checkout--paid': isPaid }"
    >
        <template #header>
            <div class="sv-checkout__header">
                <Skeleton class="min-h-[52px] w-96">
                    <CheckoutTitle
                        v-if="invoicePreview && subscription && subscriptionStartDate"
                        class="sv-checkout__title"
                        :trial-start-date="trialStartDate"
                        :trial-period="trialPeriod"
                        :subscription-start-date="subscriptionStartDate"
                        :subscription-name="subscription?.name ?? ''"
                        :amount="invoicePreview?.invoice_amount_including_tax"
                        :due-today-amount="amount ?? invoicePreview?.invoice_amount_including_tax"
                        :recurring-amount="titleRecurringAmount"
                        :has-one-off-charges="hasOneOffCharges"
                        :has-recurring-charge="hasRecurringCharge"
                        :has-usage-charges="hasUsagePricing"
                        :billing-period="subscription?.billing_period"
                        :country-code="checkoutForm.form.value.country"
                    />
                </Skeleton>
            </div>
        </template>

        <!-- content -->
        <template #content>
            <template v-if="isPaid">
                <SubscriptionPaymentCompletedCard class="sv-checkout__completed-payment" />
            </template>

            <template v-else>
                <!-- mobile order summary -->
                <OrderSummary
                    v-if="subscription && isMobileViewport"
                    class="sv-checkout__mobile-order-summary"
                    v-bind="orderSummaryProps"
                    :subscription="subscription"
                    :invoice="invoicePreview"
                    collapsible="collapsed"
                    variant="products-inline"
                    @billing-period-change="changeBillingPeriod"
                />

                <!-- plan customization -->
                <template v-if="planCustomizations">
                    <template v-for="entry in planCustomizations" :key="entry.key">
                        <PlanCustomizationEditor
                            v-if="
                                entry.seatsValues.value.length ||
                                entry.unitsValues.value.length ||
                                entry.promotionCode
                            "
                            v-bind="orderLockAttrs"
                            v-model:seats-values="entry.seatsValues.value"
                            v-model:units-values="entry.unitsValues.value"
                            class="sv-checkout__plan-customization"
                            :title="entry.title"
                            :subscription="entry.subscription"
                            :enabled-pricing-ids="[]"
                            hide-pricing-choices
                            :initial-seats-values="entry.minimums.seatsValues"
                            :initial-units-values="entry.minimums.unitsValues"
                            :max-seats-values="entry.maximums.seatsValues"
                            :max-units-values="entry.maximums.unitsValues"
                            :editable-config-ids="entry.editableConfigIds"
                            :billing-period="entry.subscription.billing_period"
                        >
                            <template v-if="entry.promotionCode?.isAllowed?.value">
                                <PromotionCodeSection
                                    class="sv-checkout__promotion-code"
                                    :promotion-code="entry.promotionCode.code.value"
                                    :is-pending="entry.promotionCode.isPending.value"
                                    @update:applied-code="
                                        (code) => setPromotionCodeOf(entry.promotionCode, code)
                                    "
                                    @remove="entry.promotionCode.remove"
                                    @apply="entry.promotionCode.apply"
                                />
                                <ErrorNotification
                                    v-if="entry.promotionCode.errorMessage.value"
                                    class="sv-checkout__promotion-error"
                                    :title="entry.promotionCode.errorMessage.value"
                                />
                            </template>
                        </PlanCustomizationEditor>
                    </template>
                </template>
                <PlanCustomizationEditor
                    v-else-if="showPlanCustomizationEditor && subscription"
                    v-bind="orderLockAttrs"
                    v-model:seats-values="seatsValuesModel"
                    v-model:units-values="unitsValuesModel"
                    v-model:enabled-pricing-ids="enabledPricingIdsModel"
                    class="sv-checkout__plan-customization"
                    :subscription="subscription"
                    :initial-seats-values="orderMeterValues.seatsValues"
                    :initial-units-values="orderMeterValues.unitsValues"
                    :billing-period="subscription.billing_period"
                    :currency="pricingCurrency"
                />

                <!-- express payment methods -->
                <ExpressPaymentMethods
                    v-if="
                        onExpressBillingInformationChange &&
                        isExpressCheckoutEnabled &&
                        !isPaymentUnconfirmed &&
                        checkoutForm.form.value.country &&
                        amount &&
                        expressPaymentMethodBillingInformation
                    "
                    class="sv-checkout__express-payment-methods"
                    :amount="amount"
                    :country-code="checkoutForm.form.value.country"
                    :locale="locale"
                    :payment-methods-options-response="paymentMethodOptions ?? []"
                    :billing-information="expressPaymentMethodBillingInformation"
                    :on-billing-information-change="onExpressBillingInformationChange"
                    :context="authorizationContext"
                    :validate-on-submit="handleExpressValidateOnSubmit"
                    @update-billing-information="handleUpdateBillingInformation"
                    @submitting="handleExpressPaymentSubmitting"
                    @payment-success="handlePaymentSuccess"
                    @payment-failed="handleExpressPaymentFailed"
                />

                <!-- customer information form -->
                <template v-if="customerForms">
                    <template v-for="customerForm in customerForms" :key="customerForm.key">
                        <CheckoutForm
                            v-model="customerForm.form.form.value"
                            class="sv-checkout__customer-form"
                            :validation="customerForm.form.validation"
                            :tax-id-check="customerForm.form.taxIdCheck"
                            :display="customerForm.display"
                            :is-type-locked="customerForm.isTypeLocked"
                            :title="customerForm.title"
                            :show-customer-info-on-top="showCustomerInfoOnTop || isPaid"
                            :is-billing-information-mandatory="
                                isBillingInformationMandatoryIn(
                                    customerForm.form.form.value.country,
                                )
                            "
                            :get-is-field-required="customerForm.form.getIsFieldRequired"
                            :shipping-address-format="customerForm.form.shippingAddressFormat.value"
                            :read-only="isPaid"
                            v-bind="orderLockAttrs"
                        />
                        <CheckoutShippingAddresses
                            v-if="customerForm.shippingAddresses"
                            v-bind="orderLockAttrs"
                            class="sv-checkout__customer-shipping-addresses"
                            :shipping-addresses="customerForm.shippingAddresses"
                            :read-only="isPaid"
                        />
                    </template>
                </template>
                <CheckoutForm
                    v-else
                    v-model="checkoutForm.form.value"
                    class="sv-checkout__customer-form"
                    :validation="checkoutForm.validation"
                    :tax-id-check="checkoutForm.taxIdCheck"
                    :read-only-email="validatedEmail"
                    :show-customer-info-on-top="showCustomerInfoOnTop || isPaid"
                    :is-billing-information-mandatory="isBillingInformationMandatory"
                    :is-shipping-address-required="isShippingAddressRequired"
                    :get-is-field-required="checkoutForm.getIsFieldRequired"
                    :shipping-address-format="checkoutForm.shippingAddressFormat.value"
                    :read-only="isPaid"
                    v-bind="orderLockAttrs"
                />

                <!-- payment methods -->
                <div class="sv-checkout__payment-methods">
                    <Skeleton variant="section" class="min-h-[130px]">
                        <div
                            v-if="
                                !isPaymentMethodsPending ||
                                (isPaymentMethodsPending && paymentMethodOptions.length > 0)
                            "
                            class="sv-checkout__payment-methods-body"
                        >
                            <Typography
                                variant="heading-3"
                                tag="h2"
                                class="sv-checkout__payment-methods-title mb-2"
                                >{{
                                    $t({
                                        defaultMessage: 'Payment method',
                                        id: 'checkout.payment_method_block.title',
                                        description:
                                            'The title of the payment method block in the checkout form',
                                    })
                                }}</Typography
                            >
                            <EmptyStatePlaceholder
                                v-if="!payment"
                                class="sv-checkout__payment-unavailable"
                                icon="credit_card_off"
                            >
                                <template #title>
                                    {{
                                        $t({
                                            defaultMessage: 'Payment is not available yet',
                                            id: 'checkout.payment_method_block.payment_unavailable_title',
                                            description:
                                                'The title shown where the payment methods go when this checkout cannot take a payment yet',
                                        })
                                    }}
                                </template>
                            </EmptyStatePlaceholder>
                            <EmptyStatePlaceholder
                                v-else-if="!paymentCountryCode"
                                class="sv-checkout__payment-methods-empty"
                                icon="captive_portal"
                            >
                                <template #title>
                                    {{
                                        $t({
                                            defaultMessage: 'Select your billing country',
                                            id: 'checkout.payment_method_block.no_country_selected_title',
                                            description:
                                                'The title shown when no country is selected',
                                        })
                                    }}
                                </template>
                                <template #message>
                                    {{
                                        $t({
                                            defaultMessage:
                                                'Payment methods will be shown after you select the billing country.',
                                            id: 'checkout.payment_method_block.no_country_selected_message',
                                            description:
                                                'The message shown when no country is selected',
                                        })
                                    }}
                                </template>
                            </EmptyStatePlaceholder>
                            <EmptyStatePlaceholder
                                v-else-if="hasPaymentMethodOptionsError"
                                class="sv-checkout__payment-methods-error"
                                icon="error"
                            >
                                <template #title>
                                    {{
                                        $t({
                                            defaultMessage: 'Could not load payment methods',
                                            id: 'checkout.payment_method_block.load_failed_title',
                                            description:
                                                'The title shown when the payment methods failed to load',
                                        })
                                    }}
                                </template>
                                <template #message>
                                    {{
                                        $t({
                                            defaultMessage: 'Check your connection and try again.',
                                            id: 'checkout.payment_method_block.load_failed_message',
                                            description:
                                                'The message shown when the payment methods failed to load',
                                        })
                                    }}
                                </template>
                                <template #action>
                                    <Button
                                        type="button"
                                        intent="secondary"
                                        size="sm"
                                        class="sv-action sv-action--secondary sv-checkout__payment-methods-retry"
                                        @click="retryPaymentMethodOptions"
                                    >
                                        {{
                                            $t({
                                                defaultMessage: 'Try again',
                                                id: 'checkout.payment_method_block.load_failed_retry_button.label',
                                                description:
                                                    'The label of the button that loads the payment methods again',
                                            })
                                        }}
                                    </Button>
                                </template>
                            </EmptyStatePlaceholder>
                            <EmptyStatePlaceholder
                                v-else-if="paymentMethodOptions.length === 0"
                                class="sv-checkout__payment-methods-empty"
                                icon="credit_card_off"
                            >
                                <template #title>
                                    {{
                                        $t({
                                            defaultMessage: 'No payment methods available',
                                            id: 'checkout.payment_method_block.no_payment_methods_available_title',
                                            description:
                                                'The title shown when there are no available payment methods',
                                        })
                                    }}
                                </template>
                            </EmptyStatePlaceholder>
                            <div
                                v-else-if="amount && paymentCountryCode"
                                class="sv-checkout__payment-form"
                            >
                                <div
                                    :class="{ 'pointer-events-none opacity-60': isFormHeld }"
                                    :inert="isFormOutOfReach || undefined"
                                >
                                    <PaymentIntegrationForm
                                        ref="paymentIntegrationFormRef"
                                        :country-code="paymentCountryCode"
                                        :context="
                                            paymentOrder
                                                ? paymentOrder.context
                                                : authorizationContext
                                        "
                                        :amount="paymentOrder ? paymentOrder.amount : amount"
                                        :email="checkoutForm.form.value.email"
                                        variant="AUTHORIZE"
                                        :payment-method-options="paymentMethodOptions ?? []"
                                        :validate-on-submit="handleValidateOnSubmit"
                                        :redirects-on-success="redirectsOnSuccess"
                                        force-store-payment-method
                                        :billing-entity-name="sellerName"
                                        :payment-in-flight-elsewhere="isExpressPaymentPending"
                                        @payment-success="handlePaymentSuccess"
                                        @payment-failed="handlePaymentFailed"
                                        @invalid="handlePaymentNotSubmitted"
                                        @submitting="handlePaymentSubmitting"
                                        @action-required="handleActionRequired"
                                    />
                                </div>
                            </div>
                        </div>
                    </Skeleton>
                </div>
            </template>
        </template>

        <template #aside>
            <!-- order summary -->
            <div class="sv-checkout__order-summary">
                <!-- The form prices again on every change, but a customer with nothing to change
                would otherwise wait on this for good. -->
                <EmptyStatePlaceholder
                    v-if="isInvoicePreviewFailed && !invoicePreview"
                    class="sv-checkout__order-summary-error"
                    icon="error"
                >
                    <template #title>
                        {{
                            $t({
                                defaultMessage: 'Could not load the price',
                                id: 'checkout.order_summary.load_failed_title',
                                description:
                                    'The title shown in the order summary when the price of the order failed to load',
                            })
                        }}
                    </template>
                    <template #message>
                        {{
                            $t({
                                defaultMessage: 'Check your connection and try again.',
                                id: 'checkout.order_summary.load_failed_message',
                                description:
                                    'The message shown in the order summary when the price of the order failed to load',
                            })
                        }}
                    </template>
                    <template #action>
                        <Button
                            type="button"
                            intent="secondary"
                            size="sm"
                            class="sv-action sv-action--secondary sv-checkout__order-summary-retry"
                            @click="retryInvoicePreview"
                        >
                            {{
                                $t({
                                    defaultMessage: 'Try again',
                                    id: 'checkout.order_summary.load_failed_retry_button.label',
                                    description:
                                        'The label of the button that loads the price of the order again',
                                })
                            }}
                        </Button>
                    </template>
                </EmptyStatePlaceholder>
                <Skeleton v-else variant="section" class="min-h-[220px]">
                    <OrderSummary
                        v-if="subscription && invoicePreview"
                        v-bind="orderSummaryProps"
                        :subscription="subscription"
                        :invoice="invoicePreview"
                        @billing-period-change="changeBillingPeriod"
                    />
                </Skeleton>
            </div>

            <template v-if="!isPaid">
                <!-- Grouped, so the gap the aside puts between its blocks does not fall between
                the code, what it reports and the button it all leads to. -->
                <div class="sv-checkout__pay flex flex-col gap-3">
                    <!-- promotion code -->
                    <PromotionCodeSection
                        v-if="isPromotionCodeAllowed"
                        class="sv-checkout__promotion-code"
                        v-bind="orderLockAttrs"
                        :promotion-code="promotionCode"
                        :is-pending="isPromotionCodePending"
                        @update:applied-code="setPromotionCode"
                        @remove="removePromotionCode"
                        @apply="applyPromotionCode"
                    />
                    <ErrorNotification
                        v-if="promotionCodeErrorMessage"
                        class="sv-checkout__promotion-error"
                        :title="promotionCodeErrorMessage"
                    />

                    <ErrorNotification
                        v-if="paymentErrorMessage"
                        class="sv-checkout__payment-error"
                        :title="paymentErrorMessage"
                    />

                    <TaxIDCheckNotice
                        v-for="(status, index) in blockingTaxIdStatuses"
                        :key="index"
                        :status="status"
                        class="sv-checkout__tax-id-error"
                    />

                    <!-- pay button-->
                    <div class="flex flex-col gap-4">
                        <Skeleton class="sv-checkout__submit-skeleton min-h-10">
                            <Button
                                v-if="invoicePreview"
                                type="button"
                                size="md"
                                class="sv-action sv-action--primary sv-action--full-width sv-checkout__submit w-full"
                                :disabled="
                                    !canPay ||
                                    isPromotionCodePending ||
                                    isInvoicePreviewPending ||
                                    isInvoicePreviewStale ||
                                    hasPaymentMethodOptionsError ||
                                    paymentMethodOptions.length === 0 ||
                                    isPaymentPending ||
                                    isTaxIdCheckPending ||
                                    isPaymentUnconfirmed
                                "
                                :loading="isPaymentPending || isTaxIdCheckPending"
                                @click="handleSubmit"
                            >
                                {{
                                    hasTrialPeriod
                                        ? $t({
                                              defaultMessage: 'Start trial',
                                              id: 'checkout.pay_and_subscribe_button_trial.label',
                                              description:
                                                  'The label of the start trial button in the checkout form',
                                          })
                                        : $t({
                                              defaultMessage: 'Pay and subscribe',
                                              id: 'checkout.pay_and_subscribe_button.label',
                                              description:
                                                  'The label of the pay and subscribe button in the checkout form',
                                          })
                                }}
                            </Button>
                        </Skeleton>

                        <Typography
                            v-if="cancelUrl"
                            tag="div"
                            variant="body-xs"
                            class="sv-checkout__cancel text-center"
                        >
                            <a :href="cancelUrl" class="text-primary-900 hover:underline">{{
                                sellerName
                                    ? $t(
                                          {
                                              defaultMessage: 'Cancel and return to {name}',
                                              id: 'checkout.cancel_link_to',
                                              description:
                                                  'The link under the pay button that leaves the checkout without paying and goes back to the shop named by the seller',
                                          },
                                          { name: sellerName },
                                      )
                                    : $t({
                                          defaultMessage: 'Cancel and return',
                                          id: 'checkout.cancel_link',
                                          description:
                                              'The link under the pay button that leaves the checkout without paying and goes back to the shop',
                                      })
                            }}</a>
                        </Typography>

                        <!-- kpis-->
                        <SecurePaymentsKPI :payment-method-options="paymentMethodOptions" />

                        <Typography
                            v-if="termsAndConditions"
                            tag="div"
                            variant="body-xs"
                            color="subtle"
                            class="sv-checkout__terms px-4 text-center"
                            data-testid="checkout-terms"
                        >
                            <MarkdownText :source="termsAndConditions" />
                        </Typography>
                    </div>
                </div>
            </template>
        </template>
    </ContentWithAsideLayout>
</template>
