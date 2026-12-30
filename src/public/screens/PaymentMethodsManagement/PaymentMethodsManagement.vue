<script setup lang="ts">
import { Button, Section, useIntl } from '@solvimon/solvimon-ui';
import { computed, ref } from 'vue';
import type { PaymentMethodsManagementProps } from './PaymentMethodsManagement.types';
import ScreenTitle from '@/components/shared/ScreenTitle/ScreenTitle.vue';
import { ContentWithAsideLayout } from '@/layouts';
import PaymentMethodsList from '@/components/payments/PaymentMethodsList/PaymentMethodsList.vue';
import PaymentMethodsLoadFailedNotice from '@/components/payments/PaymentMethodsLoadFailedNotice.vue';
import PaymentMethodForm from '@/public/components/PaymentMethodForm/PaymentMethodForm.vue';
import { useAddPaymentMethodRedirectReturn } from '@/composables/useAddPaymentMethodRedirectReturn';
import { useStoredPaymentMethodDoneLabel } from '@/composables/useStoredPaymentMethodDoneLabel';
import { usePortalScope } from '@/composables/usePortalScope';
import { ACTION_REQUEST_SCOPE_CHECKS } from '@/scopes/portalScopeChecks';

const props = defineProps<PaymentMethodsManagementProps>();
const emit = defineEmits<{ 'set-default': []; delete: []; added: [] }>();

const { $t } = useIntl();
const doneLabel = useStoredPaymentMethodDoneLabel();

const mayAddPaymentMethod = usePortalScope().isGranted(
    ACTION_REQUEST_SCOPE_CHECKS['add-payment-method'],
);

const showPaymentMethodForm = ref(false);

/**
 * Where the form opens. A customer who pressed Add scrolled to that button, so the form belongs
 * where they are, under the list. A redirect return starts the page at the top instead, and a
 * confirmation below a list of several methods is one they would have to go looking for.
 */
const isFormAboveList = ref(false);

// Back from a 3DS or bank redirect: only the form can confirm the method, so it opens on its own.
const { settle, settleStoredMethod } = useAddPaymentMethodRedirectReturn({
    open: () => {
        showPaymentMethodForm.value = true;
        isFormAboveList.value = true;
    },
});

/** Whether the gateway's confirmation is on screen, waiting for the customer to read it. */
const isShowingConfirmation = ref(false);

/**
 * A method added here needs no confirmation of its own: the customer watched it happen and it
 * appears in the list above, while leaving the spent form open would sit a save button under it
 * with nothing left to save. One authorised at a gateway is the other way round — the confirmation
 * is the first the customer sees of it, a second after the page came back, so it stays up.
 */
const handleAdded = () => {
    if (settleStoredMethod()) closePaymentMethodForm();
    else isShowingConfirmation.value = true;

    emit('added');
};

/**
 * The gateway turned the return down, or the form could not put it through. There is no longer a
 * confirmation on the way, so the button means Cancel again and what the customer adds next closes
 * the form as any other add does.
 */
const handleNotConfirmed = () => settle();

/** The one way the form closes, so nothing it was opened with outlives it. */
function closePaymentMethodForm() {
    showPaymentMethodForm.value = false;
    isShowingConfirmation.value = false;
    isFormAboveList.value = false;
    settle();
}

/**
 * The form and the action that closes it render as a pair, in one of two places, so what each is
 * given lives in one place rather than once per position.
 */
const formBindings = computed(() => ({
    customer: props.customer,
    paymentMethodOptions: props.paymentMethodOptions,
    hasOptionsHiddenByScope: props.hasOptionsHiddenByScope,
    onSuccess: handleAdded,
    onFailure: handleNotConfirmed,
}));

const closeActionBindings = computed(() => ({
    intent: isShowingConfirmation.value ? ('primary' as const) : ('secondary' as const),
    onClick: closePaymentMethodForm,
}));

/** Cancelling is for a form with something still in it; a stored method is only left behind. */
const closeButtonLabel = computed(() =>
    isShowingConfirmation.value
        ? doneLabel.value
        : $t({
              defaultMessage: 'Cancel',
              id: 'screens.payment_method_management.cancel_button',
              description:
                  'Button closing the add payment method form on the payment method management screen',
          }),
);
</script>

<template>
    <ContentWithAsideLayout>
        <template #header>
            <ScreenTitle
                :title="
                    $t({
                        defaultMessage: 'Payment methods',
                        id: 'screens.payment_method_management.title',
                        description: 'The title for the payment method management screen ',
                    })
                "
                :description="
                    $t({
                        defaultMessage:
                            'Add a new payment method or set a default payment method for your payments.',
                        id: 'screens.payment_method_management.description',
                        description:
                            'The descriptive text for the payment method management screen',
                    })
                "
            />
        </template>
        <template #content>
            <!-- Back from a gateway the form leads the screen, confirmation and all: the page is
                 restored at the top, and an action under a list of methods is as easily missed as
                 the confirmation itself was. An add the customer asked for stays below. -->
            <template v-if="showPaymentMethodForm && isFormAboveList">
                <PaymentMethodForm v-bind="formBindings" />
                <Button v-bind="closeActionBindings">{{ closeButtonLabel }}</Button>
            </template>

            <Section
                no-border
                no-spacing
                content-background="none"
                :title="
                    $t({
                        defaultMessage: 'Your payment methods',
                        id: 'screens.payment_method_management.list_title',
                        description:
                            'The title above the list of saved payment methods on the payment method management screen',
                    })
                "
            >
                <!--
                    An empty list would read as "you have none", which is not what happened. Only
                    when there is nothing to show: a reload that fails leaves the methods already
                    read in place, and hiding those behind this would lose more than it says.
                -->
                <PaymentMethodsLoadFailedNotice
                    v-if="hasPaymentMethodsError && !paymentMethods.length"
                    class="sv-payment-methods-management__list-error"
                />
                <PaymentMethodsList
                    v-else
                    :payment-methods="paymentMethods"
                    @set-default="emit('set-default')"
                    @delete="emit('delete')"
                />
            </Section>

            <template v-if="showPaymentMethodForm && !isFormAboveList">
                <PaymentMethodForm v-bind="formBindings" />
                <Button v-bind="closeActionBindings">{{ closeButtonLabel }}</Button>
            </template>

            <Button
                v-if="mayAddPaymentMethod && !showPaymentMethodForm"
                intent="secondary"
                @click="showPaymentMethodForm = true"
            >
                {{
                    $t({
                        defaultMessage: 'Add payment method',
                        id: 'screens.payment_method_management.add_button',
                        description:
                            'Button opening the add payment method form on the payment method management screen',
                    })
                }}
            </Button>
        </template>
    </ContentWithAsideLayout>
</template>
