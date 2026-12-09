import type { ComputedRef, InjectionKey } from 'vue';
import type { Config, HostPageContract } from './ConfigProvider.types';

export const CONFIG_INJECTION_KEY: InjectionKey<Config & { page: ComputedRef<HostPageContract> }> =
    Symbol('config');
