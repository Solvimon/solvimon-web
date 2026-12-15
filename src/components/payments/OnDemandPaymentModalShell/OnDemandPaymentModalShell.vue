<script setup lang="ts">
import { Button, Modal } from '@solvimon/solvimon-ui';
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

const { isAwaitingCustomer, isCovered } = useAddPaymentMethodPaneChrome(paneRef);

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
        :is-loading="isAwaitingCustomer ? false : isPending || isCovered"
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
            One real action while the gateway waits: a confirm would be refused until the challenge
            is answered, and a footer that renders nothing is not an empty footer — the modal draws
            its own pair in its place. This is also the only way out of a challenge the gateway
            never answers for.
        -->
        <template v-if="$slots.footer || isAwaitingCustomer" #footer>
            <Button
                v-if="isAwaitingCustomer"
                size="md"
                intent="secondary"
                class="sv-action sv-action--secondary sv-on-demand-modal__abandon w-full"
                @click="$emit('cancel')"
                >{{ cancelButtonText }}</Button
            >
            <slot v-else name="footer" />
        </template>
    </Modal>
</template>
