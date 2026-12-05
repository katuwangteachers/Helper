import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../components/Icons.jsx'
import IconBtn from '../components/IconBtn.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Combobox from '../components/Combobox.jsx'
import { DESIGNATIONS, defaultSchoolYear, schoolYearChoices, headerLines, isSchoolComplete } from '../lib/school.js'
import { regionOptions, provinceOptions, cityOptions, barangayOptions } from '../lib/psgc.js'
import { loadPsgc } from '../lib/psgcData.js'
import { fileToLogo } from '../lib/image.js'
import { useT } from '../components/LangContext.jsx'
import { useReadOnly } from '../components/ReadOnly.jsx'
import { READ_ONLY_TIP } from '../lib/readOnly.js'
import { yearByLabel, currentYear, archiveYear, reactivateYear, YearError } from '../lib/years.js'
import '../components/yearsUi.css'

function Field({ label, required, children }) {
  const t = useT()
  return (
    <label className="field">
      <span className="field-label">{t(label)}{required && <b aria-hidden="true"> *</b>}</span>
      {children}
    </label>
  )
}

// A field whose control is a Combobox. A plain <label> would pass clicks on the list to the box, so the label is linked by id.
function ComboField({ id, label, children }) {
  const t = useT()
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{t(label)}</label>
      {children}
    </div>
  )
}

const DESIGNATION_OPTIONS = DESIGNATIONS.map((d) => ({ id: d, label: d }))

const SAVE_TEXT = { idle: '', saving: 'Saving...', saved: '', error: 'Could not save. Try again.' }

export default function SchoolPage({ school, onChange, saveState, onGo, yearsState = null, onCreateYear = null, onOpenYear = null, onYearState = null, onDeleteYear = null }) {
  const t = useT()
  const ro = useReadOnly() // the teacher of an archived year cannot change; the school itself can
  const fileRef = useRef(null)
  const [logoError, setLogoError] = useState('')
  const set = (key) => (e) => onChange({ [key]: e.target.value })
  // The School year box picks a year: one that has a database is opened (it becomes the current year), another can be created.
  // It starts on the current school year (by today's date); it follows the open year when another year is opened later.
  const [pick, setPick] = useState(() => defaultSchoolYear(new Date()))
  const firstYear = useRef(true)
  useEffect(() => { if (firstYear.current) { firstYear.current = false; return } setPick(school.schoolYear) }, [school.schoolYear])
  const pickedYear = yearsState ? yearByLabel(yearsState, pick) : null
  // Archive, reactivate and delete the current school year (they used to be in the top-bar year menu).
  const curYear = yearsState ? currentYear(yearsState) : null
  const [yearError, setYearError] = useState('')
  const runYear = async (fn) => {
    setYearError('')
    try { onYearState(await fn()) } catch (e) { setYearError(e instanceof YearError ? t(e.message) : t('Something went wrong.')) }
  }
  const lines = headerLines(school)
  const complete = isSchoolComplete(school)

  // The address lists load the first time this page opens (they are a separate, larger file).
  const [psgc, setPsgc] = useState(null)
  const [psgcError, setPsgcError] = useState(false)
  useEffect(() => {
    let alive = true
    loadPsgc().then((db) => alive && setPsgc(db)).catch(() => alive && setPsgcError(true))
    return () => { alive = false }
  }, [])

  const regions = useMemo(() => (psgc ? regionOptions(psgc) : []), [psgc])
  const provinces = useMemo(() => (psgc ? provinceOptions(psgc, school.regionCode) : []), [psgc, school.regionCode])
  const cities = useMemo(
    () => (psgc ? cityOptions(psgc, { regionCode: school.regionCode, provinceCode: school.provinceCode }) : []),
    [psgc, school.regionCode, school.provinceCode],
  )
  const barangays = useMemo(() => (psgc && school.cityCode ? barangayOptions(psgc, school.cityCode) : []), [psgc, school.cityCode])

  // Choosing a lower level fills the levels above it. Choosing a higher one clears what no longer fits.
  const pickRegion = (o) => onChange(
    o.id === school.regionCode ? {} : { region: o.label, regionCode: o.id, province: '', provinceCode: '', city: '', cityCode: '', barangay: '' })
  const pickProvince = (o) => {
    const p = psgc.province(o.id)
    const r = psgc.region(p.region)
    onChange(o.id === school.provinceCode ? {} : { province: p.name, provinceCode: p.code, region: r.name, regionCode: r.code, city: '', cityCode: '', barangay: '' })
  }
  const pickCity = (o) => {
    const c = psgc.city(o.id)
    const p = c.province ? psgc.province(c.province) : null
    const r = psgc.region(c.region)
    onChange(o.id === school.cityCode ? {} : {
      city: c.name, cityCode: c.code, province: p ? p.name : '', provinceCode: p ? p.code : '',
      region: r.name, regionCode: r.code, barangay: '',
    })
  }
  const noProvince = Boolean(psgc && school.regionCode && !provinces.length)

  const pickLogo = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      setLogoError('')
      onChange({ logo: await fileToLogo(file) })
    } catch (err) {
      setLogoError(err.message || 'Could not read that picture.')
    }
  }

  return (
    <section className="page wide school-page">
      <PageHeader id="school" onGo={onGo}
        aside={<span className={`save-note ${saveState}`} role="status">{t(SAVE_TEXT[saveState])}</span>} />

      <div className="school-layout">
        <div className="card form">
          <h3>{t('School')}</h3>
          <Field label="School name" required>
            <input value={school.schoolName} onChange={set('schoolName')} autoComplete="off" placeholder={t('Name of your school')} />
          </Field>
          <div className="grid2">
            <Field label="School ID">
              <input value={school.schoolId} onChange={set('schoolId')} autoComplete="off" inputMode="numeric" />
            </Field>
            <Field label="Division">
              <input value={school.division} onChange={set('division')} autoComplete="off" />
            </Field>
            <Field label="District">
              <input value={school.district} onChange={set('district')} autoComplete="off" />
            </Field>
          </div>

          <h3>{t('Address')}</h3>
          <div className="grid2">
            <ComboField id="addr-region" label="Region">
              <Combobox id="addr-region" value={school.region} options={regions} onPick={pickRegion}
                onClear={() => onChange({ region: '', regionCode: '', province: '', provinceCode: '', city: '', cityCode: '', barangay: '' })}
                disabled={!psgc} placeholder={psgc ? t('Choose or type to search') : t('Loading...')} />
            </ComboField>
            <ComboField id="addr-province" label="Province">
              <Combobox id="addr-province" value={school.province} options={provinces} onPick={pickProvince}
                onClear={() => onChange({ province: '', provinceCode: '', city: '', cityCode: '', barangay: '' })}
                disabled={!psgc || noProvince} placeholder={noProvince ? t('Not needed here') : psgc ? t('Choose or type to search') : t('Loading...')} />
            </ComboField>
            <ComboField id="addr-city" label="City or municipality">
              <Combobox id="addr-city" value={school.city} options={cities} onPick={pickCity}
                onClear={() => onChange({ city: '', cityCode: '', barangay: '' })}
                disabled={!psgc} placeholder={psgc ? t('Choose or type to search') : t('Loading...')} />
            </ComboField>
            <ComboField id="addr-barangay" label="Barangay">
              <Combobox id="addr-barangay" value={school.barangay} options={barangays} allowFree
                onPick={(o) => onChange({ barangay: o.label })} onText={(t) => onChange({ barangay: t })}
                onClear={() => onChange({ barangay: '' })}
                disabled={!psgc || !school.cityCode} placeholder={school.cityCode ? t('Choose or type to search') : t('Choose the city first')} />
            </ComboField>
          </div>
          <Field label="House no., street, purok (optional)">
            <input value={school.street} onChange={set('street')} autoComplete="off" />
          </Field>
          <p className="muted">
            {psgcError
              ? t('The address list could not load. Type your address in the line above.')
              : <>{t('Pick from the list or type to search. Address list:')} {psgc ? psgc.version : t('loading')} (PSA).</>}
          </p>

          <h3>{t('Logo or seal')}</h3>
          <div className="logo-row">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickLogo} />
            <button type="button" className="logo-box logo-pick" onClick={() => fileRef.current?.click()}
                    title={school.logo ? t('Change picture') : t('Choose picture')} aria-label={school.logo ? t('Change picture') : t('Choose picture')}>
              {school.logo ? <img src={school.logo} alt={t('School logo')} /> : <span className="logo-empty"><Icon name="plus" size={22} />{t('Choose picture')}</span>}
              {school.logo && <span className="logo-over" aria-hidden="true"><Icon name="camera" size={22} /></span>}
            </button>
            <div>
              {school.logo && <IconBtn icon="trash" variant="danger" label={t('Remove')} onClick={() => onChange({ logo: '' })} />}
              <p className="muted">{t('Click the picture to change it. PNG or JPG. It is shrunk to fit and shared with devices using this app.')}</p>
              {logoError && <p className="error" role="alert">{logoError}</p>}
            </div>
          </div>

          <h3>{t('Teacher')}</h3>
          {ro && <p className="muted">{t(READ_ONLY_TIP)}</p>}
          <fieldset className="ro-fields grid2" disabled={ro}>
            <Field label="Teacher name">
              <input value={school.teacherName} onChange={set('teacherName')} autoComplete="name" />
            </Field>
            <ComboField id="designation" label="Designation">
              <Combobox id="designation" value={school.designation} options={DESIGNATION_OPTIONS} allowFree
                onPick={(o) => onChange({ designation: o.label })} onText={(t) => onChange({ designation: t })}
                onClear={() => onChange({ designation: '' })} placeholder={t('Search, for example: Teacher III')} />
            </ComboField>
          </fieldset>

          <h3>{t('School Head')}</h3>
          <div className="grid2">
            <Field label="School Head name">
              <input value={school.schoolHead} onChange={set('schoolHead')} autoComplete="off" />
            </Field>
            <ComboField id="head-designation" label="Designation">
              <Combobox id="head-designation" value={school.schoolHeadDesignation} options={DESIGNATION_OPTIONS} allowFree
                onPick={(o) => onChange({ schoolHeadDesignation: o.label })} onText={(t) => onChange({ schoolHeadDesignation: t })}
                onClear={() => onChange({ schoolHeadDesignation: '' })} placeholder={t('Search, for example: School Principal II')} />
            </ComboField>
          </div>

          <h3>{t('This school year')}</h3>
          <div className="school-year-row">
            <Field label="School year">
              <select value={pick} onChange={(e) => { const v = e.target.value; setPick(v); const y = yearsState && yearByLabel(yearsState, v); if (y && onOpenYear) onOpenYear(y.id) }}>
                {[...new Set([...schoolYearChoices(new Date()), ...((yearsState?.years || []).map((y) => y.label))])].sort().reverse().map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </Field>
            {onCreateYear && yearsState && (pickedYear
              ? <span className="chip">{t('Database ready')}</span>
              : <button type="button" className="btn secondary" onClick={() => onCreateYear(pick)}>{t('Create database for')} {pick}</button>)}
          </div>
          {curYear && pickedYear && curYear.id === pickedYear.id && onYearState && (
            <div className="school-year-row year-manage">
              {curYear.readOnly
                ? <button type="button" className="btn secondary" onClick={() => runYear(() => reactivateYear(curYear.id))}>{t('Reactivate this school year')}</button>
                : <button type="button" className="btn secondary" onClick={() => runYear(() => archiveYear(curYear.id))}>{t('Archive this school year (read only)')}</button>}
              {onDeleteYear && <button type="button" className="btn secondary danger" onClick={() => onDeleteYear(curYear)}>{t('Delete this school year')}</button>}
            </div>
          )}
          {yearError && <p className="auth-note error" role="alert">{yearError}</p>}
        </div>

        <aside className="card preview-card">
          <p className="muted">{t('Preview: the top of your answer sheets')}</p>
          <div className="letterhead">
            {school.logo && <img src={school.logo} alt="" />}
            <div>
              <strong>{lines.name || t('Your school name')}</strong>
              {lines.place && <div>{lines.place}</div>}
              {lines.address && <div>{lines.address}</div>}
              <div className="lh-term">{lines.year}</div>
            </div>
          </div>
          <div className="actions">
            <button type="button" className="btn" onClick={() => onGo('class')}>{t('Next')}: {t('Classes')}</button>
          </div>
          {!complete && <p className="muted">{t('Add the school name to mark this step done. Everything else is optional.')}</p>}
        </aside>
      </div>
    </section>
  )
}
