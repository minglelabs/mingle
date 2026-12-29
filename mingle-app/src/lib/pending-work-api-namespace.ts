// These namespaces share the v2.0.0 payload contract. v2.1.0 serves its own (v2.1.1 is rewritten onto it)
// mirrored route tree, but the queued payload shape is unchanged. Extend this
// allowlist only after verifying the queued payload contract for a new release.
const COMPATIBLE_NAMESPACES = [
  ['ios/v2.0.0', 'ios/v2.0.1', 'ios/v2.0.2', 'ios/v2.0.3', 'ios/v2.0.4', 'ios/v2.1.0', 'ios/v2.1.1'],
  ['android/v2.0.0', 'android/v2.0.1', 'android/v2.0.2', 'android/v2.0.3', 'android/v2.0.4', 'android/v2.1.0', 'android/v2.1.1'],
  ['ios/v2.2.0', 'ios/v2.2.1', 'ios/v2.3.0', 'ios/v2.3.1', 'ios/v2.3.2', 'ios/v2.3.3', 'ios/v2.3.4', 'ios/v2.4.0', 'ios/v2.4.1', 'ios/v2.4.2', 'ios/v2.4.3', 'ios/v2.5.0', 'ios/v2.6.0', 'ios/v2.6.1', 'ios/v2.6.2', 'ios/v2.6.3', 'ios/v2.6.4', 'ios/v2.6.5', 'ios/v2.6.6'],
  ['android/v2.2.0', 'android/v2.2.1', 'android/v2.3.0', 'android/v2.3.1', 'android/v2.3.2', 'android/v2.3.3', 'android/v2.3.4', 'android/v2.4.0', 'android/v2.4.2', 'android/v2.4.3', 'android/v2.5.0', 'android/v2.6.0', 'android/v2.6.1', 'android/v2.6.2', 'android/v2.6.3', 'android/v2.6.4', 'android/v2.6.5', 'android/v2.6.6'],
] as const

export function compatiblePendingWorkNamespaces(namespace: string): readonly string[] {
  return COMPATIBLE_NAMESPACES.find(group => (group as readonly string[]).includes(namespace)) ?? [namespace]
}
