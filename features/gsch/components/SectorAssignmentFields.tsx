'use client'

import { useCallback, useEffect, useState } from 'react'
import SectorSelector, { buildSectorSelections } from '@/features/gsch/components/SectorSelector'
import SubSectorSelector from '@/features/gsch/components/SubSectorSelector'
import { GSCH_LABEL } from '@/features/gsch/constants/styles'
import type { GschSector, GschSectorSelection } from '@/shared/types/gsch'

type Props = {
  sectorIds: string[]
  onSectorIdsChange: (ids: string[]) => void
  subSectorIdsBySector: Record<string, string[]>
  onSubSectorIdsBySectorChange: (map: Record<string, string[]>) => void
  disabled?: boolean
  sectorLabel?: string
  multipleSectors?: boolean
}

/**
 * Cascading sector + sub-sector fields for entity forms.
 * Parent can call `buildSectorSelections(sectorIds, subSectorIdsBySector)` when saving.
 */
export default function SectorAssignmentFields({
  sectorIds,
  onSectorIdsChange,
  subSectorIdsBySector,
  onSubSectorIdsBySectorChange,
  disabled = false,
  sectorLabel = 'Industry',
  multipleSectors = true,
}: Props) {
  const [sectorCatalog, setSectorCatalog] = useState<GschSector[]>([])

  const handleSectorsLoaded = useCallback((sectors: GschSector[]) => {
    setSectorCatalog(sectors)
  }, [])

  useEffect(() => {
    if (!multipleSectors && sectorIds.length > 1) {
      onSectorIdsChange([sectorIds[0]])
    }
  }, [multipleSectors, sectorIds, onSectorIdsChange])

  useEffect(() => {
    const keys = Object.keys(subSectorIdsBySector)
    const stale = keys.some((k) => !sectorIds.includes(k))
    if (!stale && keys.length === sectorIds.length) return
    const next: Record<string, string[]> = {}
    for (const id of sectorIds) next[id] = subSectorIdsBySector[id] || []
    onSubSectorIdsBySectorChange(next)
    // Only re-sync when sector membership changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectorIds.join('|')])

  const sectorName = (id: string) =>
    sectorCatalog.find((s) => s.id === id)?.name || 'Industry'

  const primarySectorId = sectorIds[0] || null

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <SectorSelector
        value={sectorIds}
        onChange={onSectorIdsChange}
        label={sectorLabel}
        multiple={multipleSectors}
        disabled={disabled}
        onSectorsLoaded={handleSectorsLoaded}
      />

      <div>
        <label className={GSCH_LABEL}>Sub-industry</label>
        {sectorIds.length <= 1 ? (
          <SubSectorSelector
            sectorId={primarySectorId}
            value={primarySectorId ? subSectorIdsBySector[primarySectorId] || [] : []}
            onChange={(ids) => {
              if (!primarySectorId) return
              onSubSectorIdsBySectorChange({
                ...subSectorIdsBySector,
                [primarySectorId]: ids,
              })
            }}
            disabled={disabled}
            label=""
            emptyMessage="Select an industry first"
          />
        ) : (
          <div className="space-y-3">
            {sectorIds.map((id) => {
              const count = subSectorIdsBySector[id]?.length || 0
              return (
                <div key={id}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-content-secondary">
                      {sectorName(id)}
                    </p>
                    {count > 0 ? (
                      <span className="text-xs text-content-secondary">
                        {count} selected
                      </span>
                    ) : null}
                  </div>
                  <SubSectorSelector
                    sectorId={id}
                    value={subSectorIdsBySector[id] || []}
                    onChange={(ids) => {
                      onSubSectorIdsBySectorChange({
                        ...subSectorIdsBySector,
                        [id]: ids,
                      })
                    }}
                    disabled={disabled}
                    label=""
                    emptyMessage=""
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export { buildSectorSelections }
export type { GschSectorSelection }
