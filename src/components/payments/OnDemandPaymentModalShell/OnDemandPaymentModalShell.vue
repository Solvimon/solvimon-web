<script setup lang="ts">
import { Button, Modal, useIntl } from '@solvimon/solvimon-ui';
import { computed, ref } from 'vue';
import type {
    OnDemandPaymentModalShellEmits,
    OnDemandPaymentModalShellProps,
} from './OnDemandPaymentModalShell.types';
import AddPaymentMethodPane from '@/components/payments/AddPaymentMethodPane/AddPaymentMethodPane.vue';
import SlidingPanes from '@/components/shared/SlidingPanes/SlidingPanes.vue';
import { useAddPaymentMethodPaneChrome } from '@/composables/useAddPaymentMethodPaneChrome';

defineOptions({ inheritAttrs: false });

const props = defineProps<OnDemandPaymentModalShellProps>();
defineEmits<OnDemandPaymentModalShellEmits>();

const paneRef = ref<InstanceType<typeof AddPaymentMethodPane>>();

/** The panes the host fills. The add-payment-method one is drawn here, so it is not among them. */
const hostPanes = computed(() => props.panes.filter((pane) => pane !== props.addPaymentMethodPane));

const { isAwaitingCustomer, isSaving } = useAddPaymentMethodPaneChrome(paneRef);

const { $t } = useIntl();

/**
 * Its own wording, not the host's cancel: three of the four say "Back", which steps to the pane
 * the customer came from. Leaving a challenge is not stepping back — the save goes with it.
 */
const abandonButtonText = computed(() =>
    $t({
        defaultMessage: 'Stop and close',
        id: 'on_demand_payment_modal.abandon_button.label',
        description:
            'Label of the button that leaves a payment step the gateway is waiting on the customer for',
    }),
);

defineExpose({
    submit: () => paneRef.value?.submit(),
    isSaving: computed(() => !!paneRef.value?.isSaving),
    /** So a host can tell a save it owns from one the customer is being waited on for. */
    isAwaitingCustomer,
});
</script>

<template>
    <Modal
        no-click-away
        full-screen-on-mobile
        :show-modal="showModal"
        size="lg"
        :title="title"
        :sub-title="subTitle"
        :cancel-button-text="cancelButtonText"
        :confirm-button-text="confirmButtonText"
        :is-loading="isPending && !isAwaitingCustomer"
        :no-backdrop-close="isSaving"
        :no-close-button="isAwaitingCustomer"
        @confirm="$emit('confirm')"
        @close="$emit('cancel')"
    >
        <template #body>
            <div
                class="grid grid-cols-1 gap-4"
                :class="{ 'pb-4': !noBottomSpacing }"
                v-bind="$attrs"
            >
                <SlidingPanes :panes="panes" :current="step">
                    <template #[addPaymentMethodPane]>
                        <AddPaymentMethodPane
                            ref="paneRef"
                            :customer="customer"
                            :payment-method-options="paymentMethodOptions"
                            :has-options-hidden-by-scope="hasOptionsHiddenByScope"
                            :is-loading="isPaymentMethodOptionsPending"
                            :is-active="step === addPaymentMethodPane"
                            @success="$emit('payment-success')"
                            @failure="(error) => $emit('payment-failed', error)"
                        />
                    </template>

                    <template v-for="pane in hostPanes" #[pane]>
                        <slot :name="pane" />
                    </template>
                </SlidingPanes>
            </div>
        </template>

        <!--
            One real action while the gateway waits: a confirm beside it would be refused until the
            challenge is answered, and a footer that renders nothing is not an empty footer — the
            modal draws its own pair in its place. This is also the way out of a challenge the
            gateway never answers for, which the host lets through for exactly this state.
        -->
        <template v-if="$slots.footer || isAwaitingCustomer" #footer>
            <Button
                v-if="isAwaitingCustomer"
                size="md"
                intent="secondary"
                class="sv-action sv-action--secondary sv-action--full-width sv-on-demand-modal__abandon w-full"
                @click="$emit('abandon')"
                >{{ abandonButtonText }}</Button
            >
            <slot v-else name="footer" />
        </template>
    </Modal>
</template>
