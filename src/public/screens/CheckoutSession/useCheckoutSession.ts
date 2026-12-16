import type {
    Amount,
    CheckoutSessionStatus,
    ConfiguredMeterValue,
    Invoice,
    PricingPlanSubscriptionExpanded,
} from '@solvimon/solvimon-types';
import { useIntl } from '@solvimon/solvimon-ui';
import {
    type Ref,
    computed,
    effectScope,
    onMounted,
    onScopeDispose,
    reactive,
    ref,
    shallowRef,
    watch,
} from 'vue';
import {
    type TextField,
    getCurrentMeterValues,
    getCustomerEdit,
    getMeterEdit,
    getMeterValues,
    getMissingFormFields,
    getPromotionCodes,
    getScheduleId,
    toFormState,
} from './checkoutSessionForm';
import {
    MAX_SHIPPING_ADDRESSES,
    getMissingShippingAddresses,
    getMissingShippingChoices,
    getShippingAddressEdit,
    toShippingFormState,
} from './sessionShippingAddresses';
import type {
    ChargedSchedule,
    CheckoutCustomerForm,
    CheckoutPayment,
    CheckoutPlanCustomization,
    CheckoutPromotionCode,
    CheckoutShippingAddressChoice,
    CheckoutShippingAddresses,
    CheckoutSource,
    PaymentRecovery,
    PriceSettlement,
} from '@/public/screens/Checkout/Checkout.source.types';
import type { CheckoutSessionAuthorizationContext } from '@/components/payments/PaymentIntegrationForm/PaymentIntegrationForm.types';
import { useLogger } from '@/components/providers';
import { useHostEvent } from '@/components/providers/HostElementProvider/composables/useHostEvent';
import type { PortalLinkEnding } from '@/components/providers/AuthProvider/AuthProvider.lib';
import { useCheckoutForm } from '@/components/customer/CheckoutForm/useCheckoutForm';
import {
    useShippingAddressFields,
    type ShippingAddressFields,
} from '@/components/customer/ShippingAddressForm/useShippingAddressFields';
import { readTaxIdValidation } from '@/composables/useTaxIDValidationCheck';
import { getInitialState } from '@/components/customer/CheckoutForm/CheckoutForm.lib';
import { useWatchDebounced } from '@/composables/useWatchDebounced';
import { usePaymentMethodOptions } from '@/composables/usePaymentMethodOptions';
import { isApiError, LINK_ENDINGS } from '@/services/apiError';
import { createCustomerService } from '@/services/customer';
import {
    type CheckoutSessionEdit,
    createCheckoutSessionsService,
    isEmptyCheckoutSessionPatch,
    toCheckoutSessionPatch,
} from '@/services/checkoutSessions';
import { getFirstPricingPlanScheduleOfType } from '@/utils/pricingPlanSchedule';
import { splitInvoiceByRecurrence } from '@/utils/invoice';
import { getSubscriptionName } from '@/utils/subscription';
import { safeUrlRedirect, sanitizeUrl } from '@/utils/url';
import { hasPaymentRedirectReturn } from '@/utils/paymentRedirect';
import type { CheckoutFormState } from '@/components/customer/CheckoutForm/CheckoutForm.types';
import type { OrderSummaryInvoiceSection } from '@/components/subscriptions/OrderSummaryInvoice.types';
import type {
    CheckoutSessionCustomerPatch,
    CheckoutSessionCustomizationPatch,
    CheckoutSessionEffectiveDisplay,
    CheckoutSessionNewCustomer,
    CheckoutSessionPortalUrlResponse,
    CheckoutSessionPreview,
    CheckoutSessionShippingAddress,
    CheckoutSessionShippingAddressPatch,
    CheckoutSessionSubscription,
} from '@/types/checkoutSession';

export const CHECKOUT_SESSION_EDIT_DEBOUNCE_MS = 400;
/** A preview of an older version is asked again, a few times at most, waiting twice as long each time. */
const MAX_PREVIEW_ATTEMPTS = 3;
export const PREVIEW_RETRY_DELAY_MS = 250;
export const SAVE_RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000];
const SESSION_ID_PLACEHOLDER = '{CHECKOUT_SESSION_ID}';
/** After a payment the session is read again, waiting twice as long each time, for about a minute. */
export const COMPLETION_POLL_FIRST_DELAY_MS = 1_000;
export const COMPLETION_POLL_MAX_DELAY_MS = 15_000;
export const COMPLETION_POLL_LIMIT_MS = 60_000;

const REFILLED_FIELDS: (keyof CheckoutFormState)[] = [
    'type',
    'email',
    'companyLegalName',
    'companyRegistrationNumber',
    'taxExempt',
    'taxExemptNote',
    'firstName',
    'infix',
    'lastName',
    'companyVatNumber',
    'addressLine1',
    'addressLine2',
    'postalCode',
    'city',
    'state',
    'country',
];

const copyField = <K extends keyof CheckoutFormState>(
    target: CheckoutFormState,
    source: CheckoutFormState,
    field: K,
) => {
    target[field] = source[field];
};

const pickBy = <T extends object>(
    source: T,
    keep: (key: string, value: unknown) => boolean,
): Partial<T> => {
    const picked: Partial<T> = {};
    for (const key in source) {
        if (keep(key, source[key])) picked[key] = source[key];
    }
    return picked;
};

type CheckoutForm = ReturnType<typeof useCheckoutForm>;

/** A customer that already exists cannot be edited, so its form asks for nothing. */
const NOTHING_SHOWN: CheckoutSessionEffectiveDisplay = {
    customer_type: 'HIDDEN',
    customer_details: 'HIDDEN',
    shipping_addresses: 'HIDDEN',
    address: 'HIDDEN',
    tax_ids: 'HIDDEN',
    email: 'HIDDEN',
    custom_fields: 'HIDDEN',
};

const fieldValidation = (form: CheckoutForm, field: TextField) => {
    const result: unknown = Reflect.get(form.validation.value, field);
    return typeof result === 'object' && result !== null ? result : undefined;
};

const titleOf = (customer: CheckoutSessionNewCustomer) => {
    const name = customer.individual?.name;
    return (
        (customer.type === 'ORGANIZATION'
            ? customer.organization?.legal_name
            : [name?.first_name, name?.infix, name?.last_name].filter(Boolean).join(' ')) ||
        customer.reference
    );
};

const isBadRequestOn = (error: unknown, field: string) =>
    isApiError(error) && error.statusCode === 400 && !!error.field?.endsWith(field);

/** The subscription whose promotion code a 400 refused, or `-1` when its field names none. */
const refusedPromotionCodeIndex = (error: unknown): number | undefined => {
    if (!isBadRequestOn(error, 'promotion_codes') || !isApiError(error)) return undefined;
    const match = /pricing_plan_subscriptions\.(\d+)\./.exec(error.field ?? '');
    return match ? Number(match[1]) : -1;
};

/**
 * A session subscription as the checkout's subscription. The session's copy has no id of its own yet,
 * so it goes by its template's. Without an expanded version there is nothing to render.
 */
const toPlan = (
    subscription: CheckoutSessionSubscription,
): PricingPlanSubscriptionExpanded | undefined => {
    const infos = subscription.pricing_plan_schedule_infos;
    if (!infos?.length || !infos.every(({ pricing_plan_version }) => pricing_plan_version)) {
        return undefined;
    }
    // shortcut: only the fields the checkout reads; give the source a narrower type if it reads more.
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    return {
        id: subscription.template_pricing_plan_subscription_id,
        // The name the platform gave the session wins; the read's own may be the template's.
        name: subscription.pricing_plan_subscription.name ?? subscription.name,
        billing_period: subscription.billing_period,
        billing_currency: subscription.billing_currency,
        billing_entity_id: subscription.billing_entity_id,
        billing_entity: subscription.billing_entity,
        pricing_plan_schedule_infos: infos,
    } as PricingPlanSubscriptionExpanded;
};

/** Why the session can no longer be edited: its status, or `CLOSED` for a link that is. */
export type CheckoutSessionEndState = Exclude<CheckoutSessionStatus, 'OPEN'> | 'CLOSED';

interface PromotionCodeState {
    code: Ref<string | null>;
    isPending: Ref<boolean>;
    errorMessage: Ref<string | null>;
}

export function useCheckoutSession({ portalUrlId }: { portalUrlId: string }) {
    const logger = useLogger();
    const { $t } = useIntl();
    const service = createCheckoutSessionsService();

    const portalUrl = shallowRef<CheckoutSessionPortalUrlResponse>();
    const preview = shallowRef<CheckoutSessionPreview>();
    /** The plan of each subscription, in the session's order. */
    const plans = shallowRef<(PricingPlanSubscriptionExpanded | undefined)[]>([]);
    const isSaving = ref(false);
    const isPaid = ref(false);
    /** Paid, but the session was still not done when the wait for it ran out. */
    const hasCompletionTimedOut = ref(false);

    const session = computed(() => portalUrl.value?.checkout_session);
    const isOpen = computed(
        () => portalUrl.value?.status === 'PUBLISHED' && session.value?.status === 'OPEN',
    );

    const isPreviewBehind = computed(
        () =>
            !!session.value &&
            (preview.value?.checkout_session.version ?? -1) < session.value.version,
    );

    const missingFields = computed(() => [
        ...new Set([
            ...(session.value?.missing_fields ?? []),
            ...(isPreviewBehind.value
                ? []
                : (preview.value?.checkout_session.missing_fields ?? [])),
        ]),
    ]);
    const missingFormFields = computed(() =>
        getMissingFormFields(missingFields.value, session.value?.customers.length ?? 0),
    );
    const missingShippingAddresses = computed(() =>
        getMissingShippingAddresses(missingFields.value),
    );
    const missingShippingChoices = computed(() => getMissingShippingChoices(missingFields.value));

    const displayOf = (index: number) => {
        const customer = session.value?.customers[index];
        if (!customer) return undefined;
        return (customer.customer && customer.effective_display) || NOTHING_SHOWN;
    };

    const { checkTaxID } = createCustomerService();

    /** The subscription a customer buys: one per customer, both in the session's order. */
    const subscriptionOf = (index: number) => session.value?.pricing_plan_subscriptions[index];

    const createForm = (index: number) =>
        useCheckoutForm({
            initialState: {},
            checkTaxID,
            // Every change is saved to the session, not only those that move the price.
            onRequiredFieldChange: () => {},
            display: () => displayOf(index),
            // The subscription this customer buys, which arrives with the session.
            taxIdValidation: () => readTaxIdValidation(subscriptionOf(index)),
            alsoRequired: () => missingFormFields.value[index] ?? [],
            // A guess would be saved into the merchant's session as the customer's country.
            guessCountry: false,
        });

    /** One form per customer, in session order; the first also holds the quantities. */
    const checkoutForm = createForm(0);
    const forms = shallowRef<CheckoutForm[]>([checkoutForm]);
    // Made once the session says how many customers there are, and stopped with the screen.
    const formsScope = effectScope();
    const createFormsFor = (count: number) => {
        const added = formsScope.run(() =>
            Array.from({ length: count - forms.value.length }, (_, offset) =>
                createForm(forms.value.length + offset),
            ),
        );
        if (added?.length) forms.value = [...forms.value, ...added];
    };

    const shippingDisplayOf = (index: number) => displayOf(index)?.shipping_addresses ?? 'HIDDEN';

    /** One shipping address of a customer: what the session holds and what the buyer is typing. */
    interface SessionShippingAddress {
        key: string;
        /** The address of the session this one stands for; absent for one not stored yet. */
        stored?: CheckoutSessionShippingAddress;
        /** Absent while the addresses are only shown. */
        fields?: ShippingAddressFields;
        /** Removed by the buyer, and sent as such until the session no longer holds it. */
        isRemoved?: boolean;
    }

    /** Per customer, in session order. */
    const shippingAddresses = shallowRef<SessionShippingAddress[][]>([]);
    let shippingAddressCount = 0;

    const createShippingAddress = (
        index: number,
        stored?: CheckoutSessionShippingAddress,
    ): SessionShippingAddress => {
        const customer = session.value?.customers[index]?.customer;
        const fields =
            customer && shippingDisplayOf(index) === 'EDITABLE'
                ? formsScope.run(() =>
                      useShippingAddressFields(toShippingFormState(customer, stored)),
                  )
                : undefined;
        return { key: `${index}-${++shippingAddressCount}`, stored, fields };
    };

    /** Each customer's addresses follow the session, by reference; what the buyer added waits at the end. */
    const syncShippingAddresses = () => {
        shippingAddresses.value = (session.value?.customers ?? []).map((customer, index) => {
            const current = shippingAddresses.value[index] ?? [];
            const byReference = new Map(
                current.flatMap((entry) => (entry.stored ? [[entry.stored.reference, entry]] : [])),
            );
            const stored = (customer.shipping_addresses ?? []).map((address) => {
                const existing = byReference.get(address.reference);
                if (!existing) return createShippingAddress(index, address);
                existing.stored = address;
                return existing;
            });
            return [...stored, ...current.filter((entry) => !entry.stored && !entry.isRemoved)];
        });
    };

    /**
     * After a save: what went out lines up with what the session holds now, one entry each, so an
     * address the API has just given a reference is the one the buyer added.
     */
    const applySavedShippingAddresses = (sent: SessionShippingAddress[][]) => {
        sent.forEach((entries, index) => {
            const stored = session.value?.customers[index]?.shipping_addresses ?? [];
            const kept = entries.filter((entry) => !entry.isRemoved);
            if (kept.length === stored.length) {
                kept.forEach((entry, position) => (entry.stored = stored[position]));
            }
        });
        syncShippingAddresses();
    };

    /** By subscription: the address the buyer chose, until the session holds it. */
    const wantedShippingReferences = reactive(new Map<number, string>());

    /** The customer of a subscription, by index in the session; `-1` for one that has none there. */
    const customerIndexOf = (subscription: CheckoutSessionSubscription) => {
        const { customer_reference: reference, customer_id: id } =
            subscription.pricing_plan_subscription;
        return (session.value?.customers ?? []).findIndex(
            (customer) =>
                (!!reference && customer.customer?.reference === reference) ||
                (!!id && customer.customer_id === id),
        );
    };

    /** What the checkout shows and changes of one customer's shipping addresses. */
    const shippingSections = shallowRef<CheckoutShippingAddresses[]>([]);

    const createShippingSection = (index: number): CheckoutShippingAddresses => {
        const entries = computed(() =>
            (shippingAddresses.value[index] ?? []).filter((entry) => !entry.isRemoved),
        );
        const choices = computed<CheckoutShippingAddressChoice[]>(() => {
            const subscriptions = session.value?.pricing_plan_subscriptions ?? [];
            const mine = subscriptions.flatMap((subscription, position) =>
                customerIndexOf(subscription) === index ? [position] : [],
            );
            // Only a customer with more than one address leaves a subscription anything to choose.
            if ((session.value?.customers[index]?.shipping_addresses?.length ?? 0) < 2) return [];
            return mine.map((position) => {
                const subscription = subscriptions[position];
                return {
                    key: `${position}`,
                    ...(mine.length > 1 && {
                        title:
                            subscription.pricing_plan_subscription.name ??
                            subscription.name ??
                            subscription.pricing_plan_subscription.reference,
                    }),
                    reference: computed({
                        get: () =>
                            wantedShippingReferences.get(position) ??
                            subscription.shipping_address_reference,
                        set: (reference) => {
                            if (reference) wantedShippingReferences.set(position, reference);
                        },
                    }),
                    isMissing: computed(() => missingShippingChoices.value.has(position)),
                };
            });
        });

        return {
            isEditable: computed(() => shippingDisplayOf(index) === 'EDITABLE'),
            addresses: computed(() =>
                entries.value.map(({ key, stored, fields }) => ({
                    key,
                    stored,
                    fields,
                    // Only an address the buyer added themselves may go again.
                    canRemove: !stored || stored.source === 'CHECKOUT_PAGE',
                })),
            ),
            canAdd: computed(
                () =>
                    shippingDisplayOf(index) === 'EDITABLE' &&
                    entries.value.length < MAX_SHIPPING_ADDRESSES,
            ),
            add: () => {
                shippingAddresses.value = shippingAddresses.value.map((list, position) =>
                    position === index ? [...list, createShippingAddress(index)] : list,
                );
            },
            remove: (key: string) => {
                const removed = entries.value.find((entry) => entry.key === key);
                if (!removed) return;
                if (removed.stored) {
                    removed.isRemoved = true;
                    for (const [position, reference] of [...wantedShippingReferences]) {
                        if (reference === removed.stored.reference) {
                            wantedShippingReferences.delete(position);
                        }
                    }
                }
                shippingAddresses.value = shippingAddresses.value.map((list, position) =>
                    position === index
                        ? list.filter((entry) => entry !== removed || entry.stored)
                        : list,
                );
            },
            isMissing: computed(() => missingShippingAddresses.value.has(index)),
            choices,
        };
    };

    const createShippingSectionsFor = (count: number) => {
        const added = formsScope.run(() =>
            Array.from({ length: count - shippingSections.value.length }, (_, offset) =>
                createShippingSection(shippingSections.value.length + offset),
            ),
        );
        if (added?.length) shippingSections.value = [...shippingSections.value, ...added];
    };

    const scheduleIdOf = (index: number) => {
        const subscription = session.value?.pricing_plan_subscriptions[index];
        const plan = plans.value[index];
        if (!subscription) return undefined;
        return getScheduleId(
            subscription,
            plan &&
                getFirstPricingPlanScheduleOfType({
                    pricingPlanScheduleInfos: plan.pricing_plan_schedule_infos,
                    type: 'DEFAULT',
                })?.id,
        );
    };

    /** The subscriptions that take a promotion code, by index. */
    const promotionCodeIndexes = computed(() =>
        (session.value?.pricing_plan_subscriptions ?? []).flatMap((subscription, index) =>
            subscription.options?.allow_promotion_codes === 'SINGLE' ? [index] : [],
        ),
    );
    /** By subscription: a string applies that code, `null` removes it; absent follows the session. */
    const wantedPromotionCodes = reactive(new Map<number, string | null>());

    /** The quantities of each subscription, by index; absent for one whose plan did not load. */
    const customizations = shallowRef<(CheckoutPlanCustomization | undefined)[]>([]);

    /** What a config was shown at, so one the session has no value for is not sent unchanged. */
    const shownMeterValues = (
        subscription: CheckoutSessionSubscription,
        scheduleId: string,
        key: 'seats_values' | 'units',
        bounds: 'edit_seats' | 'edit_units',
    ) =>
        getMeterValues(
            subscription.options?.[bounds],
            getCurrentMeterValues(subscription, scheduleId, key),
        ).values;

    const getCustomerChange = (index: number) => {
        const customer = session.value?.customers[index];
        const form = forms.value[index];
        // A customer that already exists cannot be edited from the checkout.
        return customer?.customer && form
            ? getCustomerEdit(
                  form.form.value,
                  customer.customer,
                  customer.effective_display ?? NOTHING_SHOWN,
                  (field) => Reflect.get(fieldValidation(form, field) ?? {}, '$invalid') === true,
              )
            : undefined;
    };

    /** Parts the API refused, by path, with the value refused: left out until that value changes. */
    const refusedParts = reactive(new Map<string, string>());
    const isRefused = (path: string, value: unknown) =>
        refusedParts.get(path) === JSON.stringify(value);

    const withoutRefusedCustomerParts = (
        patch: CheckoutSessionCustomerPatch | undefined,
        index: number,
    ): CheckoutSessionCustomerPatch | undefined => {
        if (!patch) return undefined;
        const at = `customers.${index}`;
        const { individual, organization, ...rest } = patch;
        const keep = <T extends object>(group: T | undefined, prefix: string) => {
            if (!group) return undefined;
            const kept = pickBy(group, (key, value) => !isRefused(`${prefix}.${key}`, value));
            return Object.keys(kept).length ? kept : undefined;
        };
        const keptIndividual = keep(individual, `${at}.individual`);
        const keptOrganization = keep(organization, `${at}.organization`);
        const kept: CheckoutSessionCustomerPatch = {
            ...keep(rest, at),
            ...(keptIndividual && { individual: keptIndividual }),
            ...(keptOrganization && { organization: keptOrganization }),
        };
        return Object.keys(kept).length ? kept : undefined;
    };

    /** Every part of an edit by path; a promotion code is left to its own error handling. */
    const partsOf = (edit: CheckoutSessionEdit): [string, unknown][] => [
        ...(edit.customers ?? []).flatMap((customer, index) =>
            Object.entries(customer ?? {}).flatMap(([key, value]): [string, unknown][] =>
                key === 'individual' || key === 'organization'
                    ? Object.entries(value ?? {}).map(([part, partValue]) => [
                          `customers.${index}.${key}.${part}`,
                          partValue,
                      ])
                    : [[`customers.${index}.${key}`, value]],
            ),
        ),
        ...(edit.shipping_addresses ?? []).flatMap((addresses, index): [string, unknown][] =>
            addresses ? [[`customers.${index}.shipping_addresses`, addresses]] : [],
        ),
        ...(edit.pricing_plan_subscriptions ?? []).flatMap((customizations, index) =>
            (customizations ?? []).flatMap((customization): [string, unknown][] =>
                (['seats_values', 'units'] as const).flatMap((key) =>
                    (customization[key] ?? []).map(
                        ({ pricing_item_config_id, number }): [string, unknown] => [
                            `subs.${index}.${key}.${pricing_item_config_id}`,
                            number,
                        ],
                    ),
                ),
            ),
        ),
    ];

    /**
     * The part of the edit a 400's `field` names; else all of that customer or subscription; else
     * everything sent, so a refused edit is never sent again as it was.
     */
    const rememberRefused = (edit: CheckoutSessionEdit, field: string | undefined) => {
        const [root, index, ...rest] = (field ?? '').replace(/^checkout_session\./, '').split('.');
        const prefixes =
            root === 'customers' && /^\d+$/.test(index ?? '')
                ? [['customers', index, ...rest.slice(1, 3)].join('.'), `customers.${index}`]
                : root === 'pricing_plan_subscriptions' && /^\d+$/.test(index ?? '')
                  ? [['subs', index, ...rest.slice(2, 3)].join('.'), `subs.${index}`]
                  : [];
        const parts = partsOf(edit);
        const isUnder = (path: string, prefix: string) =>
            path === prefix || path.startsWith(`${prefix}.`);
        const prefix = prefixes.find((candidate) =>
            parts.some(([path]) => isUnder(path, candidate)),
        );
        for (const [path, value] of parts) {
            if (prefix === undefined || isUnder(path, prefix)) {
                refusedParts.set(path, JSON.stringify(value));
            }
        }
    };

    /**
     * What to send for one customer's addresses: an entry per address, `{}` for one left alone and
     * `null` for one removed. An entry past the end adds an address, so one that is not filled in
     * yet, and everything behind it, is left off until it is.
     */
    const getShippingAddressesEdit = (
        index: number,
    ): (CheckoutSessionShippingAddressPatch | null)[] | undefined => {
        const customer = session.value?.customers[index];
        if (!customer?.customer || shippingDisplayOf(index) !== 'EDITABLE') return undefined;

        const storedCount = customer.shipping_addresses?.length ?? 0;
        const isNothing = (entry: CheckoutSessionShippingAddressPatch | null) =>
            entry !== null && Object.keys(entry).length === 0;
        const entries = (shippingAddresses.value[index] ?? []).map((entry) => {
            if (entry.isRemoved) return null;
            if (!entry.fields || entry.fields.validation.value.$invalid) return {};
            return (
                getShippingAddressEdit(
                    entry.fields.form.value,
                    entry.fields.format.value,
                    customer.customer!,
                    entry.stored,
                ) ?? {}
            );
        });
        const unready = entries.findIndex(
            (entry, position) => position >= storedCount && isNothing(entry),
        );
        const sent = unready === -1 ? entries : entries.slice(0, unready);
        while (sent.length && isNothing(sent[sent.length - 1])) sent.pop();
        if (!sent.length || isRefused(`customers.${index}.shipping_addresses`, sent)) {
            return undefined;
        }
        return sent;
    };

    const getEdit = (): CheckoutSessionEdit => {
        const current = session.value;
        if (!current) return {};

        const subscriptions = current.pricing_plan_subscriptions.map((subscription, index) => {
            const scheduleId = scheduleIdOf(index);
            if (!scheduleId) return undefined;

            const customization: CheckoutSessionCustomizationPatch = {
                pricing_plan_schedule_id: scheduleId,
            };
            const meters = customizations.value[index];
            if (meters) {
                const seats = getMeterEdit(
                    meters.seatsValues.value,
                    subscription.options?.edit_seats,
                    shownMeterValues(subscription, scheduleId, 'seats_values', 'edit_seats'),
                    { wholeOnly: true },
                );
                const units = getMeterEdit(
                    meters.unitsValues.value,
                    subscription.options?.edit_units,
                    shownMeterValues(subscription, scheduleId, 'units', 'edit_units'),
                    { wholeOnly: false },
                );
                const allowed = (
                    key: 'seats_values' | 'units',
                    values: ConfiguredMeterValue[] | undefined,
                ) =>
                    values?.filter(
                        ({ pricing_item_config_id, number }) =>
                            !isRefused(`subs.${index}.${key}.${pricing_item_config_id}`, number),
                    );
                const sentSeats = allowed('seats_values', seats);
                const sentUnits = allowed('units', units);
                if (sentSeats?.length) customization.seats_values = sentSeats;
                if (sentUnits?.length) customization.units = sentUnits;
            }
            const wantedCode = wantedPromotionCodes.get(index);
            if (wantedCode !== undefined && promotionCodeIndexes.value.includes(index)) {
                const codes = wantedCode ? [wantedCode] : null;
                const currentCodes = getPromotionCodes(subscription, scheduleId);
                if ((codes?.[0] ?? null) !== (currentCodes?.[0] ?? null)) {
                    customization.promotion_codes = codes;
                }
            }
            return Object.keys(customization).length > 1 ? [customization] : undefined;
        });

        return {
            customers: forms.value.map((_, index) =>
                withoutRefusedCustomerParts(getCustomerChange(index)?.patch, index),
            ),
            shipping_addresses: current.customers.map((_, index) =>
                getShippingAddressesEdit(index),
            ),
            pricing_plan_subscriptions: subscriptions,
            shipping_address_references: current.pricing_plan_subscriptions.map(
                (subscription, index) => {
                    const wanted = wantedShippingReferences.get(index);
                    return wanted && wanted !== subscription.shipping_address_reference
                        ? wanted
                        : undefined;
                },
            ),
        };
    };

    /** The edit alone, without the version, so a new version does not count as a new edit. */
    const keyOf = (edit: CheckoutSessionEdit) => {
        const body = toCheckoutSessionPatch(0, edit);
        return isEmptyCheckoutSessionPatch(body) ? '' : JSON.stringify(body);
    };
    const pendingKey = computed(() => (session.value && isOpen.value ? keyOf(getEdit()) : ''));
    /** An edit the API refused, or one a save left as it was: not sent again until it changes. */
    const settledKey = ref<string>();
    const hasUnsavedEdit = computed(
        () => !!pendingKey.value && pendingKey.value !== settledKey.value,
    );

    let isDisposed = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    onScopeDispose(() => {
        isDisposed = true;
        timers.forEach(clearTimeout);
    });
    /** Never resolves once the screen is gone, so nothing waiting on it carries on. */
    const wait = (ms: number) =>
        new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
                timers.delete(timer);
                resolve();
            }, ms);
            timers.add(timer);
        });

    const previewRuns = ref(0);
    const isPreviewPending = computed(() => previewRuns.value > 0);
    const isPreviewFailed = ref(false);

    const reportPreviewFailure = (error: unknown) =>
        logger.error('INVOICE_PREVIEW_FAILED', 'Failed to preview the checkout session', {}, error);

    /** Gives up after a few previews of an older version; the next save or settle asks again. */
    const refreshPreview = async ({ onFailure = reportPreviewFailure } = {}) => {
        previewRuns.value++;
        try {
            for (let attempt = 0; attempt < MAX_PREVIEW_ATTEMPTS; attempt++) {
                if (attempt > 0) await wait(PREVIEW_RETRY_DELAY_MS * 2 ** (attempt - 1));
                const result = await service.previewCheckoutSession(portalUrlId);
                if (
                    !preview.value ||
                    result.checkout_session.version >= preview.value.checkout_session.version
                ) {
                    preview.value = result;
                }
                isPreviewFailed.value = false;
                if (result.checkout_session.version >= (session.value?.version ?? 0)) return;
            }
        } catch (error) {
            isPreviewFailed.value = true;
            onFailure(error);
        } finally {
            previewRuns.value--;
        }
    };

    /**
     * After a save, a field the customer has not typed in since takes the session's value: what the
     * API made of a value sent, and what changed elsewhere in one left alone. A field held back as
     * invalid keeps what the customer typed.
     */
    const refillForm = (
        index: number,
        before: CheckoutSessionNewCustomer | undefined,
        sentForm: CheckoutFormState,
        sentFields: (keyof CheckoutFormState)[],
    ) => {
        const stored = getInitialState(toFormState(before));
        const fresh = getInitialState(toFormState(session.value?.customers[index]?.customer));
        const form = forms.value[index].form.value;
        for (const field of REFILLED_FIELDS) {
            const isUntypedSince = form[field] === sentForm[field];
            const isSentOrUntouched =
                sentFields.includes(field) || sentForm[field] === stored[field];
            if (isUntypedSince && isSentOrUntouched && form[field] !== fresh[field]) {
                copyField(form, fresh, field);
            }
        }
    };

    /** Each form as it is now, against the session it was filled from; `withSent`: and what goes out. */
    const snapshotForms = (withSent: boolean) =>
        forms.value.map((form, index) => ({
            before: session.value?.customers[index]?.customer,
            form: { ...form.form.value },
            fields: withSent ? (getCustomerChange(index)?.fields ?? []) : [],
        }));
    const refillForms = (snapshot: ReturnType<typeof snapshotForms>) =>
        snapshot.forEach(({ before, form, fields }, index) =>
            refillForm(index, before, form, fields),
        );

    /**
     * A refused patch wrote nothing, so a type it carried goes back to what the session holds.
     * Left standing, it would keep the blocks of the type the customer really has out of every
     * later edit, and the form would quietly stop saving.
     */
    const revertSentTypes = (edit: CheckoutSessionEdit) => {
        (edit.customers ?? []).forEach((customer, index) => {
            const form = customer?.type ? forms.value[index]?.form : undefined;
            if (form) form.value.type = session.value?.customers[index]?.customer?.type;
        });
    };

    /** Sends what the form changed, against the version last read. Never while the session is closed. */
    const save = async () => {
        if (!session.value || !isOpen.value) return;

        const edit = getEdit();
        const key = keyOf(edit);
        if (!key || key === settledKey.value) return;

        const sent = snapshotForms(true);
        // Only as far as the edit reached: an entry a truncated list left off stands for no address
        // of the saved session, and pairing the whole list against it would pair none of it.
        const sentAddresses = shippingAddresses.value.map((entries, index) =>
            entries.slice(0, edit.shipping_addresses?.[index]?.length ?? 0),
        );
        const sentCodes = new Map(wantedPromotionCodes);

        isSaving.value = true;
        try {
            try {
                portalUrl.value = await service.updateCheckoutSession(
                    portalUrlId,
                    toCheckoutSessionPatch(session.value.version, edit),
                );
            } catch (error) {
                if (!isBadRequestOn(error, 'expected_version')) throw error;

                // Changed elsewhere since it was read: the same edit goes again on the new version.
                portalUrl.value = await service.getCheckoutSession(portalUrlId);
                if (!isOpen.value) return;
                portalUrl.value = await service.updateCheckoutSession(
                    portalUrlId,
                    toCheckoutSessionPatch(portalUrl.value.checkout_session.version, edit),
                );
            }
            refillForms(sent);
            applySavedShippingAddresses(sentAddresses);
            // Saved, the session's own code shows, such as `SAVE10` for `save10`, and is not sent again.
            for (const [index, code] of sentCodes) {
                if (wantedPromotionCodes.get(index) === code) wantedPromotionCodes.delete(index);
            }

            if (keyOf(getEdit()) === key) {
                settledKey.value = key;
                logger.warn(
                    'CHECKOUT_SESSION_EDIT_NOT_APPLIED',
                    'The checkout session was saved but kept a value the customer changed',
                );
            }
        } catch (error) {
            // Either attempt: a refused code has its own handling, and a stale version is no refusal.
            const isRefusedEdit =
                isApiError(error) &&
                error.statusCode === 400 &&
                !isBadRequestOn(error, 'expected_version') &&
                refusedPromotionCodeIndex(error) === undefined;
            if (isRefusedEdit) {
                rememberRefused(edit, error.field);
                revertSentTypes(edit);
            }
            rejectPromotionCodes(error);
            throw error;
        } finally {
            isSaving.value = false;
        }
        await refreshPreview();
    };

    // One save at a time, so each one sends the version the last one returned.
    let queue: Promise<void> = Promise.resolve();
    const enqueueSave = (): Promise<void> => {
        const run = queue.then(save);
        queue = run.catch(() => {});
        return run;
    };

    const isRefusal = (error: unknown) => isApiError(error) && error.statusCode === 400;

    /** A save lost on the network or the server goes again a few times, or the price would stay stale. */
    let saveRetries = 0;
    let isSaveRetryScheduled = false;
    const retrySave = (error: unknown) => {
        const isTransient = !isApiError(error) || error.statusCode >= 500;
        if (!isTransient || isSaveRetryScheduled || saveRetries >= SAVE_RETRY_DELAYS_MS.length) {
            return;
        }
        isSaveRetryScheduled = true;
        void wait(SAVE_RETRY_DELAYS_MS[saveRetries++]).then(() => {
            isSaveRetryScheduled = false;
            return saveQuietly();
        });
    };

    const saveQuietly = (): Promise<void> =>
        enqueueSave().then(
            () => {
                saveRetries = 0;
            },
            (error) => {
                retrySave(error);
                if (isRefusal(error)) {
                    logger.warn(
                        'CHECKOUT_SESSION_UPDATE_REFUSED',
                        'The API refused a change to the checkout session',
                        { field: isApiError(error) ? error.field : undefined },
                        error,
                    );
                    return;
                }
                logger.error(
                    'CHECKOUT_SESSION_UPDATE_FAILED',
                    'Failed to save the checkout session',
                    {},
                    error,
                );
            },
        );

    useWatchDebounced(
        () => pendingKey.value,
        () => {
            saveRetries = 0;
            void saveQuietly();
        },
        { debounce: CHECKOUT_SESSION_EDIT_DEBOUNCE_MS },
    );

    const promotionCodeStates = new Map<number, PromotionCodeState>();
    const promotionCodeState = (index: number): PromotionCodeState => {
        let state = promotionCodeStates.get(index);
        if (!state) {
            state = { code: ref(null), isPending: ref(false), errorMessage: ref(null) };
            promotionCodeStates.set(index, state);
        }
        return state;
    };

    const appliedPromotionCode = (index: number) => {
        const subscription = session.value?.pricing_plan_subscriptions[index];
        return subscription
            ? (getPromotionCodes(subscription, scheduleIdOf(index))?.[0] ?? null)
            : null;
    };

    watch(session, syncShippingAddresses);

    watch(session, () => {
        for (const index of promotionCodeIndexes.value) {
            const state = promotionCodeState(index);
            if (!state.isPending.value) state.code.value = appliedPromotionCode(index);
        }
    });

    const failureMessage = (action: 'apply' | 'remove') =>
        action === 'apply'
            ? $t({
                  defaultMessage: 'Promotion code could not be applied. Please try again.',
                  id: 'checkout.promotion_code.apply_failed',
                  description: 'Error message when applying a promotion code in checkout failed',
              })
            : $t({
                  defaultMessage: 'Promotion code could not be removed. Please try again.',
                  id: 'checkout.promotion_code.remove_failed',
                  description: 'Error message when removing a promotion code in checkout failed',
              });

    /** Drops the code a 400 refused, with an inline error on its own subscription. */
    function rejectPromotionCodes(error: unknown) {
        const refused = refusedPromotionCodeIndex(error);
        if (refused === undefined) return;
        for (const [index, code] of [...wantedPromotionCodes]) {
            if (refused !== -1 && refused !== index) continue;
            wantedPromotionCodes.delete(index);
            promotionCodeState(index).errorMessage.value = code
                ? $t({
                      defaultMessage: 'This promotion code is not valid.',
                      id: 'checkout_session.promotion_code.rejected',
                      description:
                          'Error shown under the promotion code field when the code the customer entered was not accepted',
                  })
                : failureMessage('remove');
            logger.warn(
                'PROMOTION_CODE_REJECTED',
                'The promotion code was not accepted',
                {},
                error,
            );
        }
    }

    const changePromotionCode = async (
        index: number,
        code: string | null,
        action: 'apply' | 'remove',
    ) => {
        const state = promotionCodeState(index);
        wantedPromotionCodes.set(index, code);
        state.errorMessage.value = null;
        state.isPending.value = true;
        try {
            // A code refused on another subscription fails this save too; dropped, this one goes again.
            for (let attempt = 0; ; attempt++) {
                try {
                    await enqueueSave();
                    break;
                } catch (error) {
                    const refused = refusedPromotionCodeIndex(error);
                    const isOtherRefused =
                        refused !== undefined && refused !== -1 && refused !== index;
                    if (!isOtherRefused || attempt >= promotionCodeIndexes.value.length) {
                        throw error;
                    }
                }
            }
        } catch (error) {
            if (refusedPromotionCodeIndex(error) === undefined) {
                if (isRefusal(error)) {
                    logger.warn(
                        'CHECKOUT_SESSION_UPDATE_REFUSED',
                        'The API refused a change to the checkout session',
                        { field: isApiError(error) ? error.field : undefined },
                        error,
                    );
                } else {
                    logger.capture(error, {
                        code:
                            action === 'apply'
                                ? 'PROMOTION_CODE_APPLY_FAILED'
                                : 'PROMOTION_CODE_REMOVE_FAILED',
                        message: 'Failed to change the promotion code of the checkout session',
                    });
                }
                state.errorMessage.value = failureMessage(action);
            }
            wantedPromotionCodes.delete(index);
            // The rest of the edit went down with the code, so it goes again without it.
            void saveQuietly();
        } finally {
            state.isPending.value = false;
            state.code.value = appliedPromotionCode(index);
        }
    };

    const promotionCodeOf = (index: () => number): CheckoutPromotionCode => {
        const state = () => promotionCodeState(index());
        return {
            isAllowed: computed(() => isOpen.value && index() !== -1),
            code: computed({
                get: () => state().code.value,
                set: (code) => (state().code.value = code),
            }),
            isPending: computed(() => state().isPending.value),
            errorMessage: computed({
                get: () => state().errorMessage.value,
                set: (message) => (state().errorMessage.value = message),
            }),
            apply: (code) => {
                const trimmed = code?.trim();
                return trimmed ? changePromotionCode(index(), trimmed, 'apply') : undefined;
            },
            remove: () => changePromotionCode(index(), null, 'remove'),
        };
    };

    /** With one subscription that takes a code, its code is the order's, as on any checkout. */
    const orderPromotionCodeIndex = computed(() =>
        promotionCodeIndexes.value.length === 1 ? promotionCodeIndexes.value[0] : -1,
    );

    const readPlans = (response: CheckoutSessionPortalUrlResponse) => {
        plans.value = response.checkout_session.pricing_plan_subscriptions.map((subscription) => {
            const plan = toPlan(subscription);
            if (!plan) {
                logger.error(
                    'SUBSCRIPTION_LOAD_FAILED',
                    'A checkout session subscription came without its plan',
                    {},
                );
            }
            return plan;
        });
    };

    /** Each form follows its customer, and each subscription's section its quantities. */
    const fillForm = () => {
        const current = session.value;
        const subscriptions = current?.pricing_plan_subscriptions ?? [];
        customizations.value = subscriptions.map((subscription, index) => {
            const plan = plans.value[index];
            const scheduleId = scheduleIdOf(index);
            if (!plan) return undefined;
            const meters = (key: 'seats_values' | 'units', bounds: 'edit_seats' | 'edit_units') =>
                getMeterValues(
                    subscription.options?.[bounds],
                    scheduleId ? getCurrentMeterValues(subscription, scheduleId, key) : [],
                );
            const seats = meters('seats_values', 'edit_seats');
            const units = meters('units', 'edit_units');
            const allowsCode =
                promotionCodeIndexes.value.includes(index) && orderPromotionCodeIndex.value === -1;
            return {
                key: `${index}`,
                subscription: plan,
                ...(subscriptions.length > 1 && {
                    title: getSubscriptionName({
                        subscription: plan,
                        fallback: $t({
                            defaultMessage: 'Subscription',
                            description:
                                'The fallback name for when no subscription name can be determined',
                            id: 'customer_overview.subscriptions_block.fallback_subscription_name',
                        }),
                    }),
                }),
                seatsValues: ref(seats.values),
                unitsValues: ref(units.values),
                minimums: { seatsValues: seats.minimums, unitsValues: units.minimums },
                maximums: { seatsValues: seats.maximums, unitsValues: units.maximums },
                editableConfigIds: [...seats.minimums, ...units.minimums].map(
                    ({ pricing_item_config_id }) => pricing_item_config_id,
                ),
                ...(allowsCode && { promotionCode: promotionCodeOf(() => index) }),
            };
        });
        forms.value.forEach((form, index) =>
            form.updateInitialState(toFormState(current?.customers[index]?.customer)),
        );
    };

    /** Each subscription's schedule and what it charges, once for subscriptions on the same one. */
    const chargedSchedules = computed(() => {
        const byKey = new Map<string, ChargedSchedule>();
        plans.value.forEach((plan, index) => {
            if (!plan) return;
            const scheduleId = scheduleIdOf(index);
            // The session's version holds only the pricings it charges, so none is left to pick.
            const charged = {
                scheduleInfo: plan.pricing_plan_schedule_infos.find(({ id }) => id === scheduleId),
                billingPeriod: plan.billing_period,
            };
            // Each subscription's version has its own session applied, so the same schedule can differ.
            byKey.set(JSON.stringify([charged.scheduleInfo, plan.billing_period]), charged);
        });
        return [...byKey.values()];
    });

    const isLoaded = ref(false);

    // A field the session misses shows as such, typed in or not, once the session is read.
    watch([isLoaded, missingFormFields], () => {
        if (!isLoaded.value) return;
        forms.value.forEach((form, index) => {
            for (const field of missingFormFields.value[index] ?? []) {
                const touch: unknown = Reflect.get(fieldValidation(form, field) ?? {}, '$touch');
                if (typeof touch === 'function') touch();
            }
        });
    });

    const endState = computed<CheckoutSessionEndState | undefined>(() => {
        if (!portalUrl.value) return undefined;
        if (isOpen.value) return hasCompletionTimedOut.value ? 'PROCESSING' : undefined;
        const { status } = portalUrl.value.checkout_session;
        return status === 'OPEN' ? 'CLOSED' : status;
    });

    const withSessionId = (url: string | undefined) =>
        url?.replaceAll(SESSION_ID_PLACEHOLDER, encodeURIComponent(portalUrlId));
    const successUrl = computed(() => withSessionId(session.value?.success_url));
    const isRedirecting = ref(false);
    const { dispatch, componentName } = useHostEvent();
    /**
     * Whether the customer paid here, which decides which completion the host is told of. A return
     * from a gateway redirect counts: the payment was made on this page, and whether the session
     * reads `PROCESSING` and is followed or has settled to `COMPLETED` already is the PSP's timing,
     * not something a host should have to tell two different events apart by.
     */
    let hasPaidHere = hasPaymentRedirectReturn('AUTHORIZE');
    let isCompletionSent = false;
    let isRedirectCancelled = false;

    /**
     * Tells the host the session completed, once, and answers whether the redirect may go ahead.
     *
     * Every path that reaches `COMPLETED` comes through here — the first read, a save that answers
     * completed, and the polling after a payment — so a host can stop the redirect on all of them,
     * rather than only on the one the event happened to sit on. The two are kept apart because they
     * are different things to act on: a payment made here is `solvimon-payment-succeeded`, while a
     * session that was already complete when the page first saw it is
     * `solvimon-checkout-session-completed`.
     */
    const mayRedirect = (): boolean => {
        if (!isCompletionSent) {
            isCompletionSent = true;
            isRedirectCancelled = hasPaidHere
                ? !dispatch('solvimon-payment-succeeded', { componentName })
                : !dispatch('solvimon-checkout-session-completed', { componentName });
        }
        return !isRedirectCancelled;
    };

    // Read on load or returned by a save: either way the customer goes on to the merchant.
    watch(
        endState,
        (state) => {
            const url =
                state === 'COMPLETED' && mayRedirect() ? sanitizeUrl(successUrl.value ?? '') : '';
            isRedirecting.value = !!url;
            if (url) safeUrlRedirect(url);
        },
        { immediate: true },
    );

    const load = async () => {
        // The preview fails too when the link has ended: reported only once the session read is in.
        let previewFailure: unknown;
        const [response] = await Promise.all([
            service.getCheckoutSession(portalUrlId, { expanded: true }),
            refreshPreview({ onFailure: (error) => (previewFailure = error) }),
        ]);
        if (previewFailure !== undefined) reportPreviewFailure(previewFailure);
        if (response.status !== 'PUBLISHED' || response.checkout_session.status !== 'OPEN') {
            portalUrl.value = response;
            // Paid already, such as before a redirect back here: followed until it is done.
            if (response.checkout_session.status === 'PROCESSING') {
                void followSession({ isPaid: true, isRead: true });
            }
            return;
        }
        // Read once: the buyer changes quantities and codes, never the pricings a plan holds.
        readPlans(response);
        createFormsFor(response.checkout_session.customers.length);
        createShippingSectionsFor(response.checkout_session.customers.length);
        // Set together with the form, so the form is never compared with a session it has not seen.
        portalUrl.value = response;
        fillForm();
        isLoaded.value = true;

        if ((preview.value?.checkout_session.version ?? -1) < response.checkout_session.version) {
            await refreshPreview();
        }
    };

    /** Why the session could not be read: a 410 says how the link ended, anything else is `{}`. */
    const loadFailure = shallowRef<{ reason?: PortalLinkEnding; status?: string }>();

    onMounted(async () => {
        try {
            await load();
        } catch (error) {
            loadFailure.value =
                isApiError(error) && error.statusCode === 410
                    ? {
                          reason: LINK_ENDINGS[error.errorCode ?? ''] ?? 'expired',
                          status: error.checkoutSessionStatus,
                      }
                    : {};
            logger.error(
                'CHECKOUT_SESSION_LOAD_FAILED',
                'Failed to load the checkout session',
                {},
                error,
            );
        }
    });

    // shortcut: V1 sessions have one invoice; upgrade when the API returns several.
    const invoicePreview = computed<Invoice | undefined>(
        () => preview.value?.invoices?.[0]?.invoice,
    );

    /**
     * The shown invoice's lines per customer, from each subscription's own preview: the shared
     * invoice's lines name only the template, which subscriptions of one plan have in common.
     */
    const invoiceSections = computed<OrderSummaryInvoiceSection[] | undefined>(() => {
        const references = preview.value?.invoices?.[0]?.pricing_plan_subscription_references;
        if (!references || references.length < 2) return undefined;

        const sections = new Map<string, OrderSummaryInvoiceSection>();
        for (const reference of references) {
            const invoices = preview.value?.per_subscription
                ?.find((entry) => entry.pricing_plan_subscription_reference === reference)
                ?.invoice_infos.flatMap((info) => info.invoices.slice(0, 1));
            const index =
                session.value?.pricing_plan_subscriptions.findIndex(
                    (entry) => entry.pricing_plan_subscription.reference === reference,
                ) ?? -1;
            const subscription =
                session.value?.pricing_plan_subscriptions[index]?.pricing_plan_subscription;
            // Without every part the lines would no longer add up to the invoice.
            if (!invoices?.length || !subscription) return undefined;

            const key = subscription.customer_reference ?? subscription.customer_id ?? reference;
            const customer = session.value?.customers.find(
                (entry) => entry.customer?.reference === key || entry.customer_id === key,
            )?.customer;
            const section: OrderSummaryInvoiceSection = sections.get(key) ?? {
                key,
                title: customer ? titleOf(customer) : (subscription.name ?? reference),
                invoices: [],
                subscriptions: [],
            };
            section.invoices.push(...invoices);
            const summarised = customizations.value[index]?.subscription;
            if (summarised) section.subscriptions!.push(summarised);
            sections.set(key, section);
        }
        return sections.size > 1 ? [...sections.values()] : undefined;
    });
    const stopInvoiceCountWatch = watch(preview, (current) => {
        if ((current?.invoices?.length ?? 0) <= 1) return;
        logger.warn(
            'CHECKOUT_SESSION_SEVERAL_INVOICES',
            'The checkout session previewed several invoices; only the first is shown',
            { count: current?.invoices?.length },
        );
        stopInvoiceCountWatch();
    });
    const amount = computed<Amount | undefined>(() => {
        const total = preview.value?.total;
        return total ? { quantity: total.amount_incl_tax, currency: total.currency } : undefined;
    });
    const invoiceRecurrence = computed(() =>
        invoicePreview.value ? splitInvoiceByRecurrence(invoicePreview.value) : undefined,
    );
    const recurringAmount = computed<Amount | undefined>(() => {
        const split = invoiceRecurrence.value;
        if (!split) return undefined;
        if (!split.hasOneOff) return invoicePreview.value?.invoice_amount_including_tax;
        return split.hasUnattributed ? undefined : split.recurring.includingTax;
    });

    const isInvoicePreviewStale = computed(() => hasUnsavedEdit.value || isPreviewBehind.value);

    const canPay = computed(
        () =>
            isOpen.value &&
            !!amount.value &&
            !isInvoicePreviewStale.value &&
            missingFields.value.length === 0,
    );

    const settleInvoicePreview = async (): Promise<PriceSettlement> => {
        try {
            await enqueueSave();
        } catch {
            return 'FAILED';
        }
        if (isPreviewBehind.value) await refreshPreview();
        return isInvoicePreviewStale.value ? 'CHANGED' : 'SETTLED';
    };

    const {
        paymentMethodOptions,
        get: getPaymentMethodOptions,
        isPending: isPaymentMethodsPending,
        error: paymentMethodOptionsError,
    } = usePaymentMethodOptions();

    /** The options shown, by the customer and seller they were loaded for; unset when refused. */
    const loadedOptionsFor = ref<string>();
    const optionsFor = () =>
        JSON.stringify([sessionPaymentCountry.value, invoicePreview.value?.billing_entity?.id]);

    // Only the load asked last is shown; an earlier one answering after it must not claim the options.
    let latestOptionsLoad = 0;
    // Fresh every time: the session decides the options, and a save may change what it decides.
    const loadPaymentMethodOptions = () => {
        const loadingFor = optionsFor();
        const load = ++latestOptionsLoad;
        return getPaymentMethodOptions({ portalUrlId }, { fresh: true }).then(
            () => {
                if (load === latestOptionsLoad) loadedOptionsFor.value = loadingFor;
            },
            (error: unknown) => {
                logger.error(
                    'PAYMENT_METHOD_OPTIONS_LOAD_FAILED',
                    'Failed to load the payment methods that can be offered',
                    { flow: 'CHECKOUT_SESSION' },
                    error,
                );
            },
        );
    };

    /** A failed reload leaves the options on screen while they were loaded for the same payer and seller. */
    const hasPaymentMethodOptionsError = computed(
        () =>
            paymentMethodOptionsError.value !== null &&
            !(paymentMethodOptions.value.length && loadedOptionsFor.value === optionsFor()),
    );

    /** Whether the session read has completed or failed, or its link can no longer be used. */
    const readUntilDone = async (paid: boolean): Promise<boolean> => {
        try {
            const response = await service.getCheckoutSession(portalUrlId);
            // Noted before the session is taken on, so the completion it sets off is told as the
            // payment it is. Telling the host is `mayRedirect`, which every path comes through.
            if (paid && response.checkout_session.status === 'COMPLETED') hasPaidHere = true;
            // An OPEN read is not taken on: the forms would be compared with it and saved.
            if (response.status !== 'PUBLISHED' || response.checkout_session.status !== 'OPEN') {
                portalUrl.value = response;
            }
            const { status } = response.checkout_session;
            return status === 'COMPLETED' || status === 'FAILED' || response.status !== 'PUBLISHED';
        } catch (error) {
            logger.warn(
                'CHECKOUT_SESSION_COMPLETION_CHECK_FAILED',
                'Failed to read the checkout session while waiting for it to complete',
                {},
                error,
            );
            return false;
        }
    };

    /** The latest follow of the session; a new one takes over from the one before. */
    let follows = 0;

    /**
     * Reads the session until it completes or fails; a session that has left OPEN shows as such.
     * `isPaid`: a payment went through, so a session still OPEN at the end shows as processing.
     * `isRead`: the session was just read, so the first read waits like the others.
     */
    const followSession = async ({
        isPaid: paid,
        isRead = false,
    }: {
        isPaid: boolean;
        isRead?: boolean;
    }) => {
        const follow = ++follows;
        const isCurrent = () => !isDisposed && follow === follows;
        let waited = 0;
        for (let attempt = 0; isCurrent(); attempt++) {
            if ((attempt > 0 || !isRead) && (await readUntilDone(paid))) return;
            const delay = Math.min(
                COMPLETION_POLL_FIRST_DELAY_MS * 2 ** attempt,
                COMPLETION_POLL_MAX_DELAY_MS,
            );
            if (!isCurrent() || waited + delay > COMPLETION_POLL_LIMIT_MS) break;
            waited += delay;
            await wait(delay);
        }
        if (paid && isCurrent()) hasCompletionTimedOut.value = true;
    };

    /** Shows what the session still misses, in the form and in the preview. */
    const rereadSession = async () => {
        try {
            // Taken into the forms like a save's answer, so a value changed elsewhere is not sent back.
            const snapshot = snapshotForms(false);
            portalUrl.value = await service.getCheckoutSession(portalUrlId);
            refillForms(snapshot);
        } catch (error) {
            logger.error(
                'CHECKOUT_SESSION_LOAD_FAILED',
                'Failed to load the checkout session',
                {},
                error,
            );
        }
        await refreshPreview();
    };

    const recoverPaymentFailure = (
        failure: { error?: unknown; apiError?: unknown } | undefined,
    ): PaymentRecovery | undefined => {
        const error = [failure?.apiError, failure?.error].find(isApiError);
        if (!error) return undefined;
        // Another payment is in progress, or the session is no longer open: followed, so the screen
        // ends once it does, while this payment shows as not gone through and may be tried again.
        if (isBadRequestOn(error, 'checkout_session.status')) {
            void followSession({ isPaid: false });
            return undefined;
        }
        // The customer still has fields of the session to fill in.
        if (error.statusCode === 409) {
            void rereadSession();
            return undefined;
        }
        if (isBadRequestOn(error, 'payment_acceptor_id')) {
            loadedOptionsFor.value = undefined;
            void loadPaymentMethodOptions();
            return undefined;
        }
        // Priced at a version the session has moved on from: priced again, for the customer to check.
        if (isBadRequestOn(error, 'checkout_session.version')) {
            void refreshPreview();
            return 'PRICE_CHANGED';
        }
        return undefined;
    };

    /** The customer who pays: the session's payer, else the customer of the invoice. */
    const payingCustomer = computed(() => {
        const invoice = preview.value?.invoices?.[0];
        const reference = session.value?.payment?.customer_reference ?? invoice?.customer_reference;
        const id = session.value?.payment?.customer_id ?? invoice?.customer_id;
        return session.value?.customers.find(
            (customer) =>
                (!!reference && customer.customer?.reference === reference) ||
                (!!id && customer.customer_id === id),
        );
    });

    /** The payer's country as the session holds it; for a customer that already exists, the invoice's. */
    const sessionPaymentCountry = computed(() => {
        const payer = payingCustomer.value;
        const sessionCustomer = payer?.customer;
        if (sessionCustomer) {
            const address =
                sessionCustomer.organization?.registered_address ??
                sessionCustomer.individual?.residential_address;
            return address?.country || undefined;
        }
        if (!payer) return undefined;
        // shortcut: the preview's invoice customer is a stand-in (MD-5514); upgrade when the session exposes an existing customer's country.
        const invoiceCustomer = invoicePreview.value?.customer;
        if (!invoiceCustomer) return undefined;
        const address =
            'organization' in invoiceCustomer
                ? invoiceCustomer.organization?.registered_address
                : invoiceCustomer.individual?.residential_address;
        return address?.country || undefined;
    });

    const paymentCountry = computed(() => {
        const payer = payingCustomer.value;
        if (payer && !payer.customer) return sessionPaymentCountry.value;
        // The payer's form, as typed; the first while the payer is not known yet.
        const form = forms.value[payer ? (session.value?.customers.indexOf(payer) ?? 0) : 0];
        return form?.form.value.country || sessionPaymentCountry.value;
    });

    // Loaded again only when what the session decides the options by can have changed.
    watch(
        [
            isLoaded,
            isOpen,
            sessionPaymentCountry,
            () => invoicePreview.value?.billing_entity?.id,
            () => preview.value?.total?.amount_incl_tax,
            () => preview.value?.total?.currency,
        ],
        () => {
            if (isLoaded.value && isOpen.value) void loadPaymentMethodOptions();
        },
    );

    const payment: CheckoutPayment = {
        paymentMethodOptions,
        isPaymentMethodsPending,
        hasPaymentMethodOptionsError,
        retryPaymentMethodOptions: () => void loadPaymentMethodOptions(),
        countryCode: paymentCountry,
        authorizationContext: computed<CheckoutSessionAuthorizationContext | undefined>(() =>
            preview.value
                ? {
                      type: 'CHECKOUT_SESSION',
                      checkout_session: {
                          portal_url_id: portalUrlId,
                          version: preview.value.checkout_session.version,
                      },
                  }
                : undefined,
        ),
        awaitCompletion: () => void followSession({ isPaid: true }),
        recoverPaymentFailure,
    };

    const source: CheckoutSource = {
        // The first section's copy, under the name the session gives it.
        subscription: computed(() => customizations.value[0]?.subscription ?? plans.value[0]),
        // An order shown without one of its plans would ask payment for what it does not show.
        hasSubscriptionLoadFailed: computed(
            () => !!loadFailure.value || (isLoaded.value && plans.value.some((plan) => !plan)),
        ),
        orderMeterValues: computed(() => ({})),
        chargedSchedules,
        planCustomizations: computed(() =>
            customizations.value.filter((entry) => entry !== undefined),
        ),
        checkoutForm,
        customerForms: computed(() => {
            const customers = session.value?.customers ?? [];
            const shown = customers.filter(
                ({ effective_display: display }) =>
                    !Object.values(display ?? NOTHING_SHOWN).every((group) => group === 'HIDDEN'),
            );
            return customers.flatMap((customer, index): CheckoutCustomerForm[] => {
                const form = forms.value[index];
                // An existing customer cannot be edited, and the session gives nothing to show of it.
                if (!customer.customer || !form || !shown.includes(customer)) return [];
                const shipping = shippingSections.value[index];
                return [
                    {
                        key: `${index}`,
                        form,
                        display: customer.effective_display ?? undefined,
                        // `customer_type` rules the switch here; without it the type stays put.
                        isTypeLocked: true,
                        ...(shown.length > 1 && { title: titleOf(customer.customer) }),
                        ...(shipping &&
                            customer.customer.type &&
                            shippingDisplayOf(index) !== 'HIDDEN' && {
                                shippingAddresses: shipping,
                            }),
                    },
                ];
            });
        }),
        isShippingAddressRequired: false,
        invoicePreview,
        invoiceSections,
        invoicePreviewByBillingPeriod: computed(() => ({})),
        trialInvoicePreview: computed(() => undefined),
        trialPeriod: computed(() => undefined),
        isInvoicePreviewPending: computed(() => isPreviewPending.value || isSaving.value),
        isInvoicePreviewStale,
        isInvoicePreviewFailed: isPreviewFailed,
        loadInvoicePreview: () => refreshPreview(),
        settleInvoicePreview,
        amount,
        recurringAmount,
        hasOneOffCharges: computed(() => invoiceRecurrence.value?.hasOneOff ?? false),
        pricingCurrency: computed(() => preview.value?.total?.currency),
        promotionCode: promotionCodeOf(() => orderPromotionCodeIndex.value),
        payment,
        canPay,
        isPaid,
        successUrl,
        cancelUrl: computed(
            () => sanitizeUrl(withSessionId(session.value?.cancel_url) ?? '') || undefined,
        ),
        note: computed(() => session.value?.note),
    };

    return {
        source,
        /** What the screen that lists every customer and subscription reads. */
        portalUrl,
        session,
        preview,
        plans,
        isOpen,
        missingFields,
        endState,
        isRedirecting,
        loadFailure,
    };
}
