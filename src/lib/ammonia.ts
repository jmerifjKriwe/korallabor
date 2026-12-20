export type AmmoniaBasis = 'NH3' | 'NH3-N' | 'NH4'

export type AmmoniaSplit = {
  fraction: number // Anteil freies NH3 am Gesamtammoniak (0–1)
  nh3: number // mg/l NH3
  nh4: number // mg/l NH4
  nh3N: number // mg/l NH3-N
  nh4N: number // mg/l NH4-N
}

const M_N = 14.0067
const M_NH3 = 17.0305
const M_NH4 = 18.0385

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

// Deutsche Eingaben: Komma ist das Dezimaltrennzeichen, leere Felder sind ungültig.
export function parseDecimal(raw: string): number {
  const s = raw.trim()
  return s === '' ? Number.NaN : Number(s.replace(',', '.'))
}

// Ionenstärke aus praktischem Salzgehalt (psu), Meerwasserbereich 0–45.
export function ionicStrength(salinity: number): number {
  const s = clamp(Number.isFinite(salinity) ? salinity : 0, 0, 45)
  return (19.9273 * s) / (1000 - 1.005109 * s)
}

// pKa nach Emerson et al. 1975, korrigiert um die Ionenstärke (Khoo/Whitfield).
export function pKa(tempC: number, salinity: number): number {
  const t = clamp(Number.isFinite(tempC) ? tempC : 25, 0, 50)
  return 0.0901821 + 2729.92 / (t + 273.15) + (0.1552 - 0.0003142 * t) * ionicStrength(salinity)
}

// Anteil des Gesamtammoniaks, der als freies NH3 vorliegt.
export function nh3Fraction(ph: number, tempC: number, salinity: number): number {
  const p = clamp(Number.isFinite(ph) ? ph : 8.2, 0, 14)
  return 1 / (1 + Math.pow(10, pKa(tempC, salinity) - p))
}

const basisMolarMass = (basis: AmmoniaBasis) => (basis === 'NH3' ? M_NH3 : basis === 'NH4' ? M_NH4 : M_N)

// Teilt einen Gesamtammoniak-Wert der Testskala auf NH3 und NH4 auf (mg/l je Spezies).
export function splitTotalAmmonia(
  total: number,
  basis: AmmoniaBasis,
  ph: number,
  tempC: number,
  salinity: number
): AmmoniaSplit {
  const fraction = nh3Fraction(ph, tempC, salinity)
  const totalN = Math.max(0, Number.isFinite(total) ? total : 0) * (M_N / basisMolarMass(basis))
  const nh3N = totalN * fraction
  const nh4N = totalN - nh3N
  return {
    fraction,
    nh3N,
    nh4N,
    nh3: nh3N * (M_NH3 / M_N),
    nh4: nh4N * (M_NH4 / M_N)
  }
}