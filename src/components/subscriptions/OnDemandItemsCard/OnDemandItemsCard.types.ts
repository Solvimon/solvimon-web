import type { ChargeOnDemandItem } from '@solvimon/solvimon-ui';

export interface OnDemandItemsCardProps {
    items: ChargeOnDemandItem[];
    showOrderButton?: boolean;
}

export interface OnDemandItemsCardEmits {
    (e: 'order'): void;
}
