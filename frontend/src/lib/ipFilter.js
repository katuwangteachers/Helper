// IP / Non-IP / All filter for the class record and attendance pages (and the saved Test Results view).
// A learner is IP when an ethnicity is filled in on the class list (isIp in classes.js).
import { isIp } from './classes.js'

export const IP_GROUPS = ['all', 'ip', 'non']
export const ipSplit = (list, group) => (group === 'ip' ? list.filter(isIp) : group === 'non' ? list.filter((l) => !isIp(l)) : list)
export const ipCounts = (list) => { const ip = list.filter(isIp).length; return { all: list.length, ip, non: list.length - ip } }
// Goes at the end of a file name: " - IP" / " - Non-IP" / "".
export const ipSuffix = (group) => (group === 'ip' ? ' - IP' : group === 'non' ? ' - Non-IP' : '')
