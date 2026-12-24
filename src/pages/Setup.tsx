import { Icon } from '@iconify/react'
import { Card } from '../components/ui'

export function Setup() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-4">
      <Card className="w-full max-w-sm !p-8 text-center">
        <div className="w-12 h-12 rounded-[12px] bg-ink flex items-center justify-center mx-auto mb-5">
          <Icon icon="lucide:chart-line" width={22} height={22} className="text-[#e8b44a]" />
        </div>
        <h1 className="font-display text-[22px] font-semibold mb-2">Track Finance</h1>
        <p className="text-[14px] text-ink-soft leading-relaxed">
          Le service est momentanément indisponible. Réessaie dans quelques instants.
        </p>
      </Card>
    </div>
  )
}
