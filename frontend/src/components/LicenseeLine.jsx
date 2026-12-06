import { useTier } from './TierContext.jsx'

// devlock S6: "Licensed to: <name>" as one small grey line at the foot of a printed report. Nothing when there is no licensee.
export default function LicenseeLine() {
  const name = useTier().st?.licensee?.name
  if (!name) return null
  return <p className="rep-lic">Licensed to: {name}</p>
}
