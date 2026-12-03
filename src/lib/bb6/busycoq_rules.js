// How the BB(6) holdouts page decides what busycoq says about a machine. Shared by the build script
// (scripts/bb6-holdouts/fetch-busycoq.mjs) and by the live check in the browser (busycoq_live.js).

// A completed proof ends in a top-level statement about the machine run from the blank tape c0:
//   Theorem nonhalt: ~halts tm c0.      Theorem halt: halts tm c0.      (also halts_in / halts_at_trans forms, and a
//   qualified machine: halts T343.tm c0)
// Files that merely mention a machine (Eqv*.v equivalence lemmas, rule-reduction files for cryptids, partial
// analyses) lack such a statement. This is a heuristic, and it is what decides "solved", so the build script
// records the verdict for every hit.
import { keysInText } from './tm_key.js';

export const FINAL_THEOREM_RE =
	/\b(?:Theorem|Lemma|Corollary|Fact)\s+[\w']+[^:.]*:\s*(?:~\s*)?\(?\s*halts(?:_in|_at_trans)?\b(?:[^.]|\.(?=[\w']))*\bc0\b/;

/** Rocq source without its comments. Comments (* ... *) nest; an unclosed one runs to the end of the text.
 * String literals are read as Rocq reads them, in comments too ("" is a quote inside one): a (* in a string opens
 * no comment and a *) in one closes none. Proofs by reflection carry megabytes of such strings. */
export function stripComments(text) {
	let out = '',
		depth = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '"') {
			let j = i + 1;
			for (; j < text.length; j++)
				if (text[j] === '"') {
					if (text[j + 1] === '"') j++;
					else break;
				}
			if (!depth) out += text.slice(i, j + 1);
			i = j;
		} else if (text[i] === '(' && text[i + 1] === '*') depth++, i++;
		else if (depth && text[i] === '*' && text[i + 1] === ')') depth--, i++;
		else if (!depth) out += text[i];
	}
	return out;
}

/** Does this text (a whole file, or the lines a diff adds) contain a completed proof statement? Comments are
 * ignored; a proof left unfinished (Admitted, Abort) does not count. */
export function hasFinalTheorem(text) {
	const code = stripComments(text);
	return FINAL_THEOREM_RE.test(code) && !/\b(?:Admitted|Abort)\b/.test(code);
}

/** Canonical keys of the machines a verify/ file proves: those named outside comments in a file with a completed
 * proof. Eqv*.v files prove none. */
export function provedKeys(file, text) {
	if (isEqvFile(file) || !hasFinalTheorem(text)) return new Set();
	return new Set(keysInText(stripComments(text)).keys());
}

/** The folder a verify/ file is in, or null for a file directly in verify/. */
const folderOf = (file) => {
	const d = file.slice(0, Math.max(file.lastIndexOf('/'), 0));
	return d && d !== 'verify' ? d : null;
};

/** provedKeys for a set of files ([path, text] pairs), plus one rule across files: a proof split into a folder of
 * files (the final theorem in one, `Definition tm := …` in another) proves the machine its folder names, when the
 * folder's files name exactly one machine outside comments. */
export function provedByFile(entries) {
	const out = new Map(entries.map(([file, text]) => [file, provedKeys(file, text)]));
	const named = new Map(); // folder -> keys its files name outside comments
	for (const [file, text] of entries) {
		const d = folderOf(file);
		if (!d || isEqvFile(file)) continue;
		const keys = named.get(d) ?? named.set(d, new Set()).get(d);
		for (const k of keysInText(stripComments(text)).keys()) keys.add(k);
	}
	for (const [file, text] of entries) {
		const keys = named.get(folderOf(file) ?? '');
		if (keys?.size === 1 && !out.get(file).size && !isEqvFile(file) && hasFinalTheorem(text))
			out.set(file, new Set(keys));
	}
	return out;
}

/** Equivalence lemmas ("halts tm <-> halts tm'") live in Eqv*.v files: they merge machines, they do not prove any. */
export const isEqvFile = (file) => /(^|\/)Eqv/.test(file);

export const BUSYCOQ_REPO = 'ccz181078/busycoq';
export const BUSYCOQ_BRANCH = 'BB6';
