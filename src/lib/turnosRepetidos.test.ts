import { describe, expect, it } from 'vitest'
import { copiasDeMas, esDeLaImportacion, NOTA_DE_LA_IMPORTACION, turnosRepetidos } from './turnosRepetidos'

const t = (fecha: string, turno: 'M' | 'T', importado: boolean) => ({ fecha, turno, notas: importado ? NOTA_DE_LA_IMPORTACION : null })

describe('turnos repetidos: los de verdad y los de la importación (COD-026)', () => {
  it('reconoce los importados por la nota que dejaba el script', () => {
    expect(esDeLaImportacion({ notas: 'Importado desde la planilla de Google Sheets.' })).toBe(true)
    expect(esDeLaImportacion({ notas: null })).toBe(false)
    expect(esDeLaImportacion({ notas: 'Cerró Sandra' })).toBe(false)
  })

  it('separa los grupos, en orden de fecha, y cuenta las copias de más', () => {
    const r = turnosRepetidos([
      t('2026-08-31', 'T', true), t('2026-08-31', 'T', true), t('2026-08-31', 'T', true),
      t('2026-08-01', 'M', false), t('2026-08-01', 'M', true),
      t('2026-11-03', 'M', false), t('2026-11-03', 'M', false),
      t('2026-11-03', 'T', false),
    ])
    expect(r.deLaImportacion.map((g) => `${g[0].fecha} ${g[0].turno} ×${g.length}`)).toEqual(['2026-08-01 M ×2', '2026-08-31 T ×3'])
    expect(r.deVerdad.map((g) => `${g[0].fecha} ${g[0].turno} ×${g.length}`)).toEqual(['2026-11-03 M ×2'])
    expect(copiasDeMas(r.deLaImportacion)).toBe(3)
    expect(copiasDeMas(r.deVerdad)).toBe(1)
  })
})
