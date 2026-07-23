'use client'

import dynamic from 'next/dynamic'

// ssr:false must live inside a Client Component — cannot be used in Server Components
const ShipmentsTabsClient = dynamic(
    () => import('./shipments-tabs').then(m => m.ShipmentsTabs),
    { ssr: false }
)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ShipmentsTabsWrapper(props: any) {
    return <ShipmentsTabsClient {...props} />
}
