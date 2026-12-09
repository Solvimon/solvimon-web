import { inject, type InjectionKey } from 'vue';
import { COMPONENT_TAG_PREFIX } from '@/constants';

/**
 * Returns the component name with a prefix. A host that has to coexist with another SDK bundle
 * gives its own, so the two register different tags instead of fighting over one.
 */
export function getComponentName(componentName: string, prefix = COMPONENT_TAG_PREFIX): string {
    return `${prefix}${componentName}`;
}

export function injectOrThrow<T>(key: InjectionKey<T>, providerName: string): T {
    const value = inject(key);

    if (!value) {
        throw new Error(`${providerName} is not provided`);
    }

    return value;
}
