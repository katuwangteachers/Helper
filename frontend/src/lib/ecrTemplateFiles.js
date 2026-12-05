// s32: the set Excel templates, loaded when a class record is downloaded (they are separate files, not part of the app code).
import ECR from '../templates/ECR.xlsx?url'
import FINAL from '../templates/FINAL.xlsx?url'
import gmrcECR from '../templates/gmrcECR.xlsx?url'
import sshsECR from '../templates/sshsECR.xlsx?url'
import sshsFINAL from '../templates/sshsFINAL.xlsx?url'
import ECRALL from '../templates/ECRALL.xlsx?url'
import TR from '../templates/TR.xlsx?url'
import SF2 from '../templates/SF2.xlsx?url'

const URLS = { ECRALL, ECR, FINAL, gmrcECR, sshsECR, sshsFINAL, TR, SF2 }

export async function loadTemplate(name) {
  const res = await fetch(URLS[name])
  if (!res.ok) throw new Error('TEMPLATE_MISSING')
  return new Uint8Array(await res.arrayBuffer())
}
