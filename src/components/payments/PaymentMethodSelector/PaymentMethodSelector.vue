<script setup lang="ts">
import {
    Button,
    FormMessage,
    PaymentMethod,
    RadioGroupExtended,
    Typography,
    useIntl,
} from '@solvimon/solvimon-ui';
import { computed, toRef } from 'vue';
import type {
    PaymentMethodSelectorEmits,
    PaymentMethodSelectorProps,
} from './PaymentMethodSelector.types';
import { usePaymentMethodSelectorOptions } from './usePaymentMethodSelectorOptions';
import EmptyStatePlaceholder from '@/components/checkout/EmptyStatePlaceholder.vue';
import { usePortalScope } from '@/composables/usePortalScope';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';

const props = withDefaults(defineProps<PaymentMethodSelectorProps>(), {
    showAddOption: true,
});
const emit = defineEmits<PaymentMethodSelectorEmits>();

const { $t } = useIntl();

const { options, paymentMethodsById } = usePaymentMethodSelectorOptions(
    toRef(props, 'paymentMethods'),
);

const selectedValue = computed<string | boolean | undefined>({
    get: () => props.modelValue,
    set: (value) => emit('update:modelValue', typeof value === 'string' ? value : undefined),
});

const hasPaymentMethods = computed(() => props.paymentMethods.length > 0);

const mayAddPaymentMethod = usePortalScope().isGranted(
    ACTION_REQUEST_SCOPE_CHECKS['add-payment-method'],
);
const canAddPaymentMethod = computed(
    () => mayAddPaymentMethod && props.paymentMethodOptions?.length !== 0,
);
</script>

<template>
    <div class="sv-payment-method-selector grid grid-cols-1 gap-2">
        <EmptyStatePlaceholder
            v-if="!hasPaymentMethods && !canAddPaymentMethod"
            class="sv-payment-method-selector__empty"
            icon="credit_card_off"
        >
            <template #title>
                {{
                    $t({
                        defaultMessage: 'No payment methods available',
                        description:
                            'Shown in place of the payment method choice when the customer has nothing stored and nothing can be added',
                        id: 'payment_method_selector.empty_state.title',
                    })
                }}
            </template>
        </EmptyStatePlaceholder>

        <template v-else>
            <div>
                <RadioGroupExtended
                    v-if="hasPaymentMethods"
                    v-model="selectedValue"
                    class="sv-payment-method-selector__options"
                    name="payment-method"
                    direction="column"
                    :options="options"
                    :label="label"
                    :required="required"
                    :disabled="disabled"
                    :error="error"
                    :show-radio="false"
                >
                    <template #prefix="{ optionValue }">
                        <PaymentMethod
                            class="sv-payment-method-selector__option-content grow"
                            :payment-method="paymentMethodsById[String(optionValue)]"
                        />
                    </template>

                    <template #label="{ option }">
                        <span class="sr-only">{{ option.label }}</span>
                    </template>
                </RadioGroupExtended>
            </div>

            <Button
                v-if="showAddOption && canAddPaymentMethod"
                class="sv-action sv-action--secondary sv-action--full-width sv-payment-method-selector__add w-full"
                intent="secondary"
                icon-prefix="add"
                type="button"
                size="sm"
                :disabled="disabled"
                @click="emit('add-payment-method')"
            >
                {{
                    $t({
                        defaultMessage: 'Add payment method',
                        description: 'Label of the button that adds a new payment method',
                        id: 'payment_method_selector.add_payment_method',
                    })
                }}
            </Button>

            <Typography
                v-else-if="showAddOption"
                variant="body-sm"
                color="subtle"
                tag="p"
                class="sv-payment-method-selector__unavailable"
            >
                {{
                    $t({
                        defaultMessage:
                            'There are no available payment methods. Please contact support for more information.',
                        description:
                            'Shown in place of the add button when the customer cannot add any payment method',
                        id: 'payment_method_selector.no_payment_methods_available',
                    })
                }}
            </Typography>

            <FormMessage
                v-if="error && !hasPaymentMethods"
                class="sv-payment-method-selector__error"
                :message="error"
                variant="error"
            />
        </template>
    </div>
</template>
