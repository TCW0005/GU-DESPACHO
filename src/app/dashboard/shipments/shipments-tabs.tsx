'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ActiveBoxesList } from '../dispatch/active-boxes-list'
import { PalletsView } from './pallets-view'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface ShipmentsTabsProps {
    availableBoxes: any[]
    allActiveBoxes: any[]
    activePallets: any[]
    isAdmin: boolean
    defaultTab: string
}

export function ShipmentsTabs({
    availableBoxes,
    allActiveBoxes,
    activePallets,
    isAdmin,
    defaultTab,
}: ShipmentsTabsProps) {
    return (
        <Tabs defaultValue={defaultTab}>
            <TabsList className="grid w-full max-w-xs grid-cols-2">
                <TabsTrigger value="cajas">📦 Cajas Sueltas</TabsTrigger>
                <TabsTrigger value="tarimas">🏗️ Tarimas</TabsTrigger>
            </TabsList>

            <TabsContent value="cajas" className="mt-6">
                <ActiveBoxesList
                    boxes={availableBoxes}
                    models={[]}
                    isAdmin={isAdmin}
                    mode="shipping"
                />
            </TabsContent>

            <TabsContent value="tarimas" className="mt-6">
                <PalletsView
                    pallets={activePallets}
                    availableBoxes={allActiveBoxes.filter((b: any) => !b.pallet_id)}
                />
            </TabsContent>
        </Tabs>
    )
}
