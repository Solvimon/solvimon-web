<script setup lang="ts">
import { Modal } from '@solvimon/solvimon-ui';
import { computed, ref } from 'vue';
import type {
    OnDemandPaymentModalShellEmits,
    OnDemandPaymentModalShellProps,
} from './OnDemandPaymentModalShell.types';
import AddPaymentMethodPane from '@/components/payments/AddPaymentMethodPane/AddPaymentMethodPane.vue';
import SlidingPanes from '@/components/shared/SlidingPanes/SlidingPanes.vue';

defineOptions({ inheritAttrs: false });

const props = defineProps<OnDemandPaymentModalShellProps>();
defineEmits<OnDemandPaymentModalShellEmits>();

const paneRef = ref<InstanceType<typeof AddPaymentMethodPane>>();

/** The panes the host fills. The add-payment-method one is drawn here, so it is not among them. */
const hostPanes = computed(() => props.panes.filter((pane) => pane !== props.addPaymentMethodPane));

/**
 * The gateway has handed the customer something to do inside the pane — a 3-D Secure challenge, a
 * QR code. The dialog stands back for it: its cover would take the challenge out of reach, and
 * every action it offers is refused until the challenge is answered.
 */
const isAwaitingCustomer = computed(() => !!paneRef.value?.isAwaitingCustomer);

defineExpose({
    submit: () => paneRef.value?.submit(),
    isSaving: computed(() => !!paneRef.value?.isSaving),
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
            Filled but empty while the gateway waits on the customer, so the dialog draws neither
            the host's actions nor its own: each would be refused until the challenge is answered,
            and a dead button says less than none.
        -->
        <template v-if="$slots.footer || isAwaitingCustomer" #footer>
            <slot v-if="!isAwaitingCustomer" name="footer" />
        </template>
    </Modal>
</template>
