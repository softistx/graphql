/** One part of a `multipart/mixed` body: its `content-type` header and its text. */
export interface Part {
	readonly contentType: string | undefined;
	readonly body: string;
}

/** Whether a `content-type` names `multipart/mixed`, parameters aside. */
export function isMultipart(contentType: string | null): boolean {
	return /^\s*multipart\/mixed\s*(;|$)/i.test(contentType ?? '');
}

/** The `boundary` parameter of a `content-type`, quoted or not. */
export function boundaryOf(contentType: string | null): string | undefined {
	const match = /;\s*boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(contentType ?? '');
	return match?.[1] ?? match?.[2];
}

/**
 * The parts of a `multipart/mixed` body, each yielded as soon as its closing
 * delimiter arrives, however the chunks cut the text. What comes before the
 * first delimiter (the preamble) and after the closing `--boundary--` is
 * dropped; of the part headers only `content-type` is read. The body is
 * cancelled when the reading ends, whichever way.
 */
export async function* readParts(
	body: ReadableStream<Uint8Array>,
	boundary: string,
): AsyncGenerator<Part, void, undefined> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	const delimiter = `--${boundary}`;
	let buffer = '';
	let started = false;
	let delimited = false;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			buffer += done
				? decoder.decode()
				: decoder.decode(value, { stream: true });
			for (let step = take(buffer, delimiter, started, delimited); step; ) {
				buffer = step.rest;
				started = true;
				delimited = step.delimited;
				if (step.part) yield step.part;
				if (step.closing) return;
				step = take(buffer, delimiter, started, delimited);
			}
			if (done) return;
		}
	} finally {
		await reader.cancel().catch(() => {});
	}
}

interface Step {
	readonly part: Part | undefined;
	readonly rest: string;
	readonly closing: boolean;
	/** The rest starts with a delimiter whose line has not arrived whole. */
	readonly delimited: boolean;
}

/**
 * The next delimiter of the buffer: the part before it (none before the
 * first), handed over as soon as the delimiter starts, since servers write
 * the next one right after a payload; and what follows its line, once whole.
 */
function take(
	buffer: string,
	delimiter: string,
	started: boolean,
	delimited: boolean,
): Step | undefined {
	let at = delimited ? 0 : buffer.indexOf(delimiter);
	// A delimiter starts a line.
	while (at > 0 && buffer[at - 1] !== '\n')
		at = buffer.indexOf(delimiter, at + 1);
	if (at < 0) return undefined;
	const part =
		started && !delimited
			? partOf(buffer.slice(0, at).replace(/\r?\n$/, ''))
			: undefined;
	const after = buffer.slice(at + delimiter.length);
	const closing = after.startsWith('--');
	const newline = after.indexOf('\n');
	if (after.length < 2 || (!closing && newline < 0)) {
		if (!part && delimited) return undefined;
		return { part, rest: buffer.slice(at), closing: false, delimited: true };
	}
	return {
		part,
		rest: closing ? '' : after.slice(newline + 1),
		closing,
		delimited: false,
	};
}

/** Headers, a blank line, the body; a part with no header starts with the blank line. */
function partOf(text: string): Part {
	const blank = /^\r?\n/.exec(text) ?? /\r?\n\r?\n/.exec(text);
	if (!blank) return { contentType: undefined, body: text };
	const headers = blank.index === 0 ? '' : text.slice(0, blank.index);
	const contentType = /^content-type:[ \t]*(.*?)[ \t]*$/im.exec(headers)?.[1];
	return { contentType, body: text.slice(blank.index + blank[0].length) };
}
