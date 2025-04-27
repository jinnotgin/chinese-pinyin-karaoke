<template>
	<div class="karaoke-app">
		<h1>Chinese Karaoke Lyrics</h1>

		<!-- API Key Toggle -->
		<div class="api-key-toggle">
			<button @click="showApiKeyInput = !showApiKeyInput" class="toggle-api-key-button">
				{{ showApiKeyInput ? 'Hide' : 'Show' }} API Key Input
			</button>
		</div>

		<!-- API Key Input (Conditional) -->
		<div v-if="showApiKeyInput" class="api-key-section">
			<label for="gemini-key">Gemini API Key:</label>
			<input id="gemini-key" type="password" v-model="geminiApiKey" placeholder="Enter your Gemini API Key" />
			<p class="api-key-notice">
				Your API key is stored locally in this browser and
				never sent anywhere except to Google Gemini.
			</p>
		</div>

		<!-- Search Section -->
		<div class="search-section">
			<input type="text" v-model="searchQuery" @keyup.enter="handleSearch"
				placeholder="Search song (e.g., 月亮代表我的心 Teresa Teng)" />
			<button @click="handleSearch" :disabled="isLoadingSearch || !searchQuery">
				{{ isLoadingSearch ? 'Searching...' : 'Search' }}
			</button>
		</div>

		<!-- Loading / Error Messages -->
		<div v-if="isLoadingLyrics" class="loading">Loading lyrics...</div>
		<!-- Updated loading message for streaming -->
		<div v-if="isLoadingConversion" class="loading">
			Converting lyrics... {{ conversionProgress }}
		</div>
		<div v-if="errorMessage" class="error">{{ errorMessage }}</div>

		<!-- Search Results -->
		<div v-if="searchResults.length > 0 && !selectedSong" class="search-results">
			<h2>Search Results:</h2>
			<ul>
				<li v-for="result in searchResults" :key="result.id">
					<button @click="selectSong(result)" :disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch">
						{{ result.trackName }} - {{ result.artistName }} ({{ formatDuration(result.duration) }})
					</button>
				</li>
			</ul>
		</div>

		<!-- Selected Song & Lyrics -->
		<div
			v-if="selectedSong && ((processedLyrics && processedLyrics.lines) || selectedSong.instrumental || isLoadingConversion || isLoadingLyrics)"
			class="lyrics-display">
			<div class="song-header">
				<button @click="goBackToSearch" class="back-button">← Back</button> <!-- Simplified text -->
				<button @click="refreshLyrics" class="refresh-button" :disabled="isLoadingLyrics || isLoadingConversion">
					↻ Refresh
				</button>
			</div>
			<h2>{{ selectedSong.trackName }}</h2>
			<h3>{{ selectedSong.artistName }}</h3>
			<p><em>{{ selectedSong.albumName }} ({{ formatDuration(selectedSong.duration) }})</em></p>

			<!-- Display logic based on processedLyrics and instrumental flag -->
			<div v-if="processedLyrics && processedLyrics.lines && processedLyrics.lines.length > 0" class="lyrics-content">

				<!-- Render Chinese Lyrics with Pinyin AND Singer Tags -->
				<div v-if="processedLyrics.isChinese" class="lyrics-chinese">
					<!-- Iterate over line objects -->
					<div v-for="(line, lineIndex) in processedLyrics.lines" :key="`line-${lineIndex}`" class="lyrics-line">
						<!-- Display Singer Tag if present -->
						<span v-if="line.singerTag" class="singer-tag">
							{{ line.singerTag }}
						</span>
						<!-- Iterate over character/pinyin pairs -->
						<span v-for="(item, itemIndex) in line.items" :key="`item-${lineIndex}-${itemIndex}`"
							class="char-pinyin-pair">
							<span class="pinyin">{{ item.pinyin || ' ' }}</span> <!-- Non-breaking space for empty -->
							<span class="char">{{ item.char }}</span>
						</span>
						<!-- Handle empty lines properly -->
						<span v-if="!line.singerTag && line.items.length === 0 && line.originalText === ''"
							class="char-pinyin-pair">
							<span class="pinyin"> </span>
							<span class="char"> </span>
						</span>
					</div>
				</div>

				<!-- Render English/Other/Fallback Lyrics -->
				<div v-else class="lyrics-plain">
					<!-- Ensure originalText exists before rendering -->
					<p v-for="(line, index) in processedLyrics.lines" :key="`plain-line-${index}`">
						<!-- Render original text, use non-breaking space for empty lines -->
						{{ (line.originalText != null && line.originalText !== '') ? line.originalText : ' ' }}
					</p>
				</div>
			</div>
			<!-- Only show instrumental message if NOT loading and IS instrumental -->
			<div v-else-if="selectedSong.instrumental && !isLoadingLyrics && !isLoadingConversion">
				<p><i>(Instrumental)</i></p>
			</div>
			<!-- Only show no lyrics if NOT loading conversion/lyrics and not instrumental -->
			<div
				v-else-if="!isLoadingLyrics && !isLoadingConversion && !selectedSong.instrumental && (!processedLyrics || processedLyrics.lines.length === 0)">
				<!-- Adjusted condition -->
				<p><i>No lyrics found or available for processing.</i></p>
			</div>
			<!-- Loading message is handled globally above -->

		</div>

		<!-- Search History -->
		<div v-if="searchHistory.length > 0 && !selectedSong" class="search-history">
			<h2>Search History</h2>
			<ul>
				<!-- Changed key to item.id for stability if items are removed -->
				<li v-for="(item, index) in searchHistory" :key="item.id" class="history-item">
					<button @click="selectFromHistory(item)" :disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch"
						class="history-select-button">
						{{ item.trackName }} - {{ item.artistName }}
					</button>
					<button @click="removeHistoryItem(index)" title="Remove from history"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch" class="history-remove-button">
						✕
					</button>
				</li>
			</ul>
			<button @click="clearHistory" v-if="searchHistory.length > 0" class="clear-history-button">Clear History</button>
		</div>

	</div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';

// --- Reactive State ---
const geminiApiKey = ref('');
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null);
// Initialize processedLyrics: { isChinese: boolean, lines: Array<{ singerTag: string|null, items: Array<{ char: string, pinyin: string|null }>, originalText?: string }> }
const processedLyrics = ref(null);
const searchHistory = ref([]);
const showApiKeyInput = ref(false); // Controls API Key section visibility

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false);
const conversionProgress = ref(''); // For streaming progress feedback
const errorMessage = ref('');

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
// Stick to flash as requested - DO NOT CHANGE MODEL
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent';
const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const MAX_HISTORY = 20;
const API_INPUT_CHUNK_SIZE = 20; // Number of lines to send per API call

// Gemini JSON Schema (Ensure it matches the prompt instructions exactly)
const GEMINI_LYRICS_SCHEMA = {
	type: "OBJECT", properties: { lines: { type: "ARRAY", description: "An array where each element represents a line from the original lyrics chunk.", items: { type: "OBJECT", description: "Represents a single line with its singer tag (if any), characters, and corresponding pinyin.", properties: { singerTag: { type: "STRING", nullable: true, description: "The identified singer/speaker tag (e.g., '[MALE]', '[DUET]', '[John]:') found EXACTLY at the beginning of the line, including brackets and any trailing colon. Should be null if no such tag is detected at the very start." }, chars: { type: "ARRAY", description: "An array of single characters (Simplified Chinese or original non-Chinese) for the *lyric portion* of the line (excluding the singer tag). Preserve original case for non-Chinese. Each element must be a single character string.", items: { type: "STRING" } }, pinyins: { type: "ARRAY", description: "An array of Hanyu Pinyin strings (with tone marks) corresponding to the characters in the 'chars' array. Use null for non-Chinese characters or punctuation/symbols. This array MUST have the same length as the 'chars' array.", items: { type: "STRING", nullable: true } } }, required: ["singerTag", "chars", "pinyins"] } } }, required: ["lines"]
};


// --- API Functions ---

async function searchSongs(query) {
	if (!query) return;
	isLoadingSearch.value = true;
	errorMessage.value = '';
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null; // Clear lyrics on new search

	try {
		const url = `${LRCLIB_BASE_URL}/api/search?q=${encodeURIComponent(query)}`;
		const response = await fetch(url);
		if (!response.ok) {
			throw new Error(`LRCLIB search failed: ${response.statusText}`);
		}
		const data = await response.json();
		searchResults.value = data || [];
		if (searchResults.value.length === 0) {
			errorMessage.value = `No results found for "${query}". Try different keywords.`;
		}
	} catch (error) {
		console.error('Error searching songs:', error);
		errorMessage.value = `Error searching songs: ${error.message}`;
	} finally {
		isLoadingSearch.value = false;
	}
}

async function getLyrics(songId) {
	errorMessage.value = '';
	try {
		const url = `${LRCLIB_BASE_URL}/api/get/${songId}`;
		const response = await fetch(url);

		if (response.status === 404) {
			console.warn(`Lyrics not found in LRCLIB for ID: ${songId}`);
			return { plainLyrics: null, syncedLyrics: null, instrumental: false };
		}
		if (!response.ok) {
			throw new Error(`LRCLIB get failed: ${response.statusText}`);
		}
		const data = await response.json();
		return data;
	} catch (error) {
		console.error('Error getting lyrics:', error);
		errorMessage.value = `Error fetching lyrics: ${error.message}`;
		return null;
	}
}


// --- Helper Function to Transform Raw Gemini Line Data ---
function transformRawLineData(lineData, originalLineText = "??") {
	if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins) || typeof lineData.singerTag === 'undefined') {
		console.warn(`Invalid line structure received from API:`, lineData, `Original line approx: "${originalLineText}"`);
		// Return a fallback structure representing the original text unprocessed
		return { items: [], singerTag: null, originalText: `[Invalid API Data] ${originalLineText}` };
	}

	const singerTag = lineData.singerTag === "" || lineData.singerTag === undefined ? null : lineData.singerTag;

	const maxLength = Math.max(lineData.chars.length, lineData.pinyins.length);
	if (lineData.chars.length !== lineData.pinyins.length) {
		console.warn(`Mismatched lengths. Chars: ${lineData.chars.length}, Pinyins: ${lineData.pinyins.length}. Padding/truncating. Orig: "${originalLineText}"`, lineData);
	}

	const items = [];
	for (let i = 0; i < maxLength; i++) {
		const char = (i < lineData.chars.length && typeof lineData.chars[i] === 'string') ? lineData.chars[i] : '?';
		const pinyin = (i < lineData.pinyins.length && (typeof lineData.pinyins[i] === 'string' || lineData.pinyins[i] === null)) ? lineData.pinyins[i] : null;
		items.push({ char, pinyin });
	}

	const reconstructedOriginal = lineData.chars.join('');

	if (!singerTag && items.length === 0 && reconstructedOriginal.trim() === "") {
		return { items: [], singerTag: null, originalText: "" };
	}

	return { items, singerTag, originalText: reconstructedOriginal };
}


// --- MODIFIED: Stream Processing Function (Processes ONE chunk) ---
async function streamProcessLyricsChunk(lyricsChunkText, apiKey, schema, onLinesReceived, onError, onComplete) {
	if (!lyricsChunkText || !lyricsChunkText.trim()) {
		console.log("Skipping empty lyrics chunk for streaming.");
		onComplete();
		return;
	}

	let accumulatedJsonText = '';
	let lastProcessedLineIndex = -1;
	let fullResponseReceived = false;
	let finalError = null;
	let processedLineCount = 0;

	// Prompt remains the same as provided previously
	const prompt = `
    Analyze the following chunk of song lyrics line by line. Your output MUST be ONLY the JSON object matching the schema.
    For each line in this chunk:
    1. Identify Tag: Check if the line starts EXACTLY with a tag enclosed in square brackets (e.g., '[MALE]:', '[DUET]', '[背景]'). It might include a colon.
    2. Extract Tag: If a starting tag is found, extract it fully (including brackets and any trailing colon) into 'singerTag'. The rest of the line is the lyric content.
    3. No Tag: If no starting tag is found, set 'singerTag' to null. The entire line is the lyric content.
    4. Process Lyric Content:
       a. Create 'chars' array: For each character in the lyric content:
          - If it's a Chinese character, rewrite it as Simplified Chinese character. (e.g. 龍 = 龙, 車 = 车, 繞 = 绕, 讓 = 让)
          - If it's a non-Chinese character (letter, number, punctuation, symbol, emoji), use null.
       b. Create 'pinyins' array: Create a parallel array to 'chars'. For each corresponding character in the 'chars' array:
          - If it's a Chinese character, provide its Hanyu Pinyin with tone marks (e.g., "mā", "mǎ", "ma").
          - If it's a non-Chinese character (letter, number, punctuation, symbol, emoji), use null.
          - This array MUST have the exact same length as the 'chars' array.
    5. Line Structure: Maintain the original line structure FROM THE INPUT CHUNK. Each input line corresponds to one object in the output 'lines' array. An empty input line should result in an object with singerTag: null, chars: [], pinyins: []. Preserve whitespace characters within lines if they are part of the lyrics (excluding leading/trailing whitespace unless meaningful).
    6. Strict JSON Output: Respond ONLY with the JSON object conforming to the provided schema. Do not include explanations, markdown formatting (like \`\`\`json), or any text outside the JSON structure. Ensure the final output is a single, valid JSON object containing the 'lines' array for this chunk.

    Lyrics Chunk:
    ---
    ${lyricsChunkText}
    ---
    `;

	try {
		const requestBody = {
			contents: [{ parts: [{ text: prompt }] }],
			generationConfig: {
				response_mime_type: "application/json",
				response_schema: schema,
			},
			safetySettings: [
				{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
				{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
			]
		};
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;

		const response = await fetch(requestUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', },
			body: JSON.stringify(requestBody),
		});

		if (!response.ok) {
			let errorBodyText = await response.text();
			console.error("Gemini Fetch Error Response Body:", errorBodyText);
			let errorMessage = `Gemini API error (${response.status} ${response.statusText})`;
			try {
				const errorJson = JSON.parse(errorBodyText);
				errorMessage += `: ${errorJson.error?.message || 'Unknown error structure'}`;
			} catch (e) { /* ignore json parse error */ }
			if (response.status === 400 && errorBodyText.includes("API_KEY_INVALID")) {
				throw new Error(`Invalid Gemini API Key. Please check your key. Server message: ${errorMessage}`);
			}
			if (response.status === 403) {
				throw new Error(`Permission denied. Ensure the Gemini API is enabled for your key and project. Server message: ${errorMessage}`);
			}
			if (response.status === 429) {
				throw new Error(`Rate limit exceeded. Please wait and try again. Server message: ${errorMessage}`);
			}
			if (response.status === 400) {
				errorMessage = `Gemini API Bad Request (${response.status}): Check prompt or data. ${errorMessage}`;
				if (errorBodyText.includes("schema is invalid")) {
					errorMessage += " (Possible Schema Issue)";
				} else if (errorBodyText.includes("prompt is invalid")) {
					errorMessage += " (Possible Prompt Issue)";
				}
			}
			throw new Error(errorMessage);
		}

		if (!response.body) throw new Error("Response body is null (Streaming)");

		const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
		let done = false;
		let currentBuffer = '';

		while (!done) {
			const { value, done: streamDone } = await reader.read();
			done = streamDone;

			if (value) {
				currentBuffer += value;
				let lines = currentBuffer.split('\n');
				let processedSSELinesCount = 0;

				for (let i = 0; i < lines.length - 1; i++) {
					const line = lines[i].trim();
					processedSSELinesCount++;
					if (line.startsWith('data:')) {
						const jsonDataChunk = line.substring(5).trim();
						if (!jsonDataChunk) continue;

						try {
							const chunkData = JSON.parse(jsonDataChunk);
							const textContent = chunkData.candidates?.[0]?.content?.parts?.[0]?.text;

							if (textContent !== undefined && textContent !== null) {
								accumulatedJsonText += textContent;

								try {
									let potentialJsonString = accumulatedJsonText.trim();
									if (potentialJsonString.startsWith('```json')) potentialJsonString = potentialJsonString.substring(7).trimStart();
									if (potentialJsonString.endsWith('```')) potentialJsonString = potentialJsonString.substring(0, potentialJsonString.length - 3).trimEnd();

									const linesMatch = potentialJsonString.match(/"lines"\s*:\s*(\[.*)/s);
									if (linesMatch && linesMatch[1]) {
										let linesArrayString = linesMatch[1];
										let currentParsedObjects = [];
										const objectRegex = /\{(?![^{}]*\{)[^{}]*?\}/g;
										let match;
										let parseableSegment = '[';
										let objectsFoundCount = 0;
										let lastIndex = 0;

										while ((match = objectRegex.exec(linesArrayString)) !== null) {
											if (match.index >= lastIndex) {
												try {
													const tempParsed = JSON.parse(match[0]);
													if (tempParsed && typeof tempParsed === 'object' && tempParsed.chars && tempParsed.pinyins) {
														if (objectsFoundCount > 0) parseableSegment += ',';
														parseableSegment += match[0];
														objectsFoundCount++;
														lastIndex = match.index + match[0].length;
													} else {
														break;
													}
												} catch (objParseError) {
													break;
												}
											}
										}
										parseableSegment += ']';

										if (objectsFoundCount > 0) {
											try {
												currentParsedObjects = JSON.parse(parseableSegment);
											} catch (segmentParseError) {
												currentParsedObjects = [];
											}
										}

										if (Array.isArray(currentParsedObjects) && currentParsedObjects.length > lastProcessedLineIndex + 1) {
											const newRawLines = currentParsedObjects.slice(lastProcessedLineIndex + 1);
											const originalChunkLines = lyricsChunkText.split('\n');
											const transformedNewLines = newRawLines.map((rawLine, idx) => {
												const originalIndexInChunk = lastProcessedLineIndex + 1 + idx;
												const originalText = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} not found]`;
												return transformRawLineData(rawLine, originalText);
											});

											if (transformedNewLines.length > 0) {
												onLinesReceived(transformedNewLines);
												lastProcessedLineIndex += transformedNewLines.length;
												processedLineCount += transformedNewLines.length;
											}
										}
									}
								} catch (incrementalParseError) {
									// Ignore incremental errors, final parse is key
								}

							} else {
								const finishReason = chunkData.candidates?.[0]?.finishReason;
								const safetyRatings = chunkData.candidates?.[0]?.safetyRatings;
								const promptFeedback = chunkData.promptFeedback;

								if (promptFeedback?.blockReason) {
									console.error(`Gemini prompt blocked: ${promptFeedback.blockReason}`, promptFeedback);
									throw new Error(`Gemini blocked the request: ${promptFeedback.blockReason}`);
								}
								if (safetyRatings?.some(r => r.blocked)) {
									const blockedReason = safetyRatings.find(r => r.blocked)?.category || 'Unknown Safety Category';
									console.error(`Gemini response blocked due to safety ratings: ${blockedReason}`, safetyRatings);
									throw new Error(`Gemini blocked the response due to safety settings (${blockedReason}).`);
								}
								if (finishReason && finishReason !== 'STOP') {
									console.warn(`Stream for chunk finished with reason: ${finishReason}`);
									if (finishReason === 'MAX_TOKENS') {
										finalError = new Error("Processing stopped on chunk: Maximum response length reached.");
									} else if (finishReason === 'SAFETY') {
										const blockedReason = safetyRatings?.find(r => r.blocked)?.category || promptFeedback?.blockReason || 'Unknown Safety Reason';
										finalError = new Error(`Processing stopped on chunk due to safety settings (${blockedReason}).`);
									} else {
										finalError = new Error(`Processing chunk stopped unexpectedly: ${finishReason}`);
									}
								}
								if (finishReason === 'STOP') {
									fullResponseReceived = true;
								}
							}
						} catch (parseError) {
							console.error(`Error parsing SSE data chunk:`, parseError, `Chunk: "${jsonDataChunk}"`);
							if (!finalError) finalError = new Error(`Error parsing streaming data: ${parseError.message}`);
						}
					}
				}
				if (processedSSELinesCount > 0) {
					currentBuffer = lines[lines.length - 1];
				}
			}

			if (done) break;
		}

		let finalParsedLines = [];
		if (accumulatedJsonText) {
			accumulatedJsonText = accumulatedJsonText.trim();
			if (accumulatedJsonText.startsWith('```json')) accumulatedJsonText = accumulatedJsonText.substring(7).trimStart();
			if (accumulatedJsonText.endsWith('```')) accumulatedJsonText = accumulatedJsonText.substring(0, accumulatedJsonText.length - 3).trimEnd();

			if (accumulatedJsonText) {
				try {
					const finalResult = JSON.parse(accumulatedJsonText);
					if (finalResult && finalResult.lines && Array.isArray(finalResult.lines)) {
						finalParsedLines = finalResult.lines;
					} else {
						console.error("Final JSON structure incorrect for chunk:", finalResult);
						if (!finalError) finalError = new Error("Received invalid final JSON structure from API for chunk.");
					}
				} catch (finalParseError) {
					console.error("!!! Failed to parse FINAL accumulated JSON for chunk !!!", finalParseError);
					console.error("Final Accumulated Text for chunk:", `"${accumulatedJsonText}"`);
					if (!finalError) finalError = new Error(`Failed to parse final API response for chunk: ${finalParseError.message}`);
				}
			}
		}

		if (finalParsedLines.length > lastProcessedLineIndex + 1) {
			const newRawLines = finalParsedLines.slice(lastProcessedLineIndex + 1);
			const originalChunkLines = lyricsChunkText.split('\n');
			const transformedNewLines = newRawLines.map((rawLine, idx) => {
				const originalIndexInChunk = lastProcessedLineIndex + 1 + idx;
				const originalText = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} not found]`;
				return transformRawLineData(rawLine, originalText);
			});
			if (transformedNewLines.length > 0) {
				onLinesReceived(transformedNewLines);
				lastProcessedLineIndex += transformedNewLines.length;
				processedLineCount += transformedNewLines.length;
			}
		}

		const inputChunkLineCount = lyricsChunkText.split('\n').length;
		if (!finalError && (processedLineCount < inputChunkLineCount) && fullResponseReceived) {
			// console.warn(`Processed ${processedLineCount} lines, but input chunk had ${inputChunkLineCount}. Potential truncation or parsing issue in chunk.`);
		}

	} catch (error) {
		console.error('!!! Error in streamProcessLyricsChunk Execution !!!:', error);
		finalError = error;
	} finally {
		if (finalError) {
			onError(finalError);
		}
		onComplete();
	}
}


// --- MODIFIED: Main Conversion Function using Chunking & Streaming ---
async function convertChineseLyrics(plainLyrics) {
	if (!geminiApiKey.value) {
		errorMessage.value = "Please enter your Gemini API Key to process Chinese lyrics.";
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
		showApiKeyInput.value = true; // Show the input if key is missing
		return;
	}

	if (plainLyrics && CHINESE_REGEX.test(plainLyrics)) {
		isLoadingConversion.value = true;
		errorMessage.value = '';
		conversionProgress.value = '(Preparing...)';

		processedLyrics.value = { isChinese: true, lines: [] };
		let totalLinesProcessed = 0;
		const linesArray = plainLyrics.split('\n');
		const totalInputLines = linesArray.length;
		const numChunks = Math.ceil(totalInputLines / API_INPUT_CHUNK_SIZE);
		let overallError = null;

		try {
			for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
				if (overallError) break;

				const startIndex = chunkIndex * API_INPUT_CHUNK_SIZE;
				const endIndex = startIndex + API_INPUT_CHUNK_SIZE;
				const currentChunkLines = linesArray.slice(startIndex, endIndex);
				const chunkText = currentChunkLines.join('\n');

				if (!chunkText.trim()) {
					// Also add empty lines to processedLyrics if the chunk was just empty lines
					if (currentChunkLines.every(l => l.trim() === '')) {
						const emptyLineObjects = currentChunkLines.map(() => ({ items: [], singerTag: null, originalText: "" }));
						if (processedLyrics.value?.lines) {
							processedLyrics.value.lines = processedLyrics.value.lines.concat(emptyLineObjects);
							totalLinesProcessed += emptyLineObjects.length;
						}
					}
					continue; // Skip API call for empty or whitespace-only chunks
				}


				conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;

				await new Promise((resolve, reject) => {
					const handleNewLines = (newLines) => {
						if (processedLyrics.value?.lines) {
							processedLyrics.value.lines = processedLyrics.value.lines.concat(newLines);
							totalLinesProcessed += newLines.length;
							conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
							// Use requestAnimationFrame for smoother UI updates during rapid streaming
							requestAnimationFrame(() => {
								if (isLoadingConversion.value) {
									conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
								}
							});
						} else {
							console.error("processedLyrics state is invalid when receiving lines.");
						}
					};

					const handleStreamError = (error) => {
						console.error(`Error during conversion (Chunk ${chunkIndex + 1}):`, error);
						errorMessage.value = `Error during conversion: ${error.message}. Partial results may be shown.`;
						overallError = error;
						conversionProgress.value = `(Error in Chunk ${chunkIndex + 1})`;
						reject(error);
					};

					const handleStreamComplete = () => {
						resolve();
					};

					streamProcessLyricsChunk(
						chunkText,
						geminiApiKey.value,
						GEMINI_LYRICS_SCHEMA,
						handleNewLines,
						handleStreamError,
						handleStreamComplete
					).catch(setupError => {
						handleStreamError(new Error(`Setup error for chunk ${chunkIndex + 1}: ${setupError.message}`));
					});
				});

			}

		} catch (error) {
			console.error('!!! Overall error during chunked conversion !!!:', error);
			if (!errorMessage.value) {
				errorMessage.value = `An unexpected error occurred during conversion: ${error.message}`;
			}
			overallError = error;
		} finally {
			isLoadingConversion.value = false;
			if (overallError) {
				conversionProgress.value = `(Finished with error)`;
			} else {
				conversionProgress.value = `(Complete - ${totalLinesProcessed} lines processed)`;
			}
			// Slightly longer timeout for progress message
			setTimeout(() => { if (!isLoadingConversion.value) conversionProgress.value = ''; }, 5000);

			if (overallError && (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0)) {
				console.warn("Conversion failed, falling back to plain text display.");
				processedLyrics.value = {
					isChinese: false,
					lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
				};
			} else if (!overallError && totalLinesProcessed < totalInputLines) {
				console.warn(`Conversion finished, but processed lines (${totalLinesProcessed}) differ from input (${totalInputLines}). Might indicate partial success or empty lines.`);
				// Ensure the total line count matches by potentially adding empty lines if needed
				// This is complex to get right perfectly without knowing exactly *which* lines were missed
				// For now, we accept the potentially shorter output if the API didn't return everything.
			}
		}

	} else {
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
		isLoadingConversion.value = false;
		conversionProgress.value = '';
	}
}

// --- Event Handlers ---
function handleSearch() {
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchSongs(searchQuery.value);
}

async function selectSong(songResult) {
	if (isLoadingLyrics.value || isLoadingConversion.value || selectedSong.value?.id === songResult.id) {
		if (selectedSong.value?.id === songResult.id) searchResults.value = [];
		return;
	}

	selectedSong.value = { ...songResult, instrumental: false };
	searchResults.value = [];
	processedLyrics.value = null;
	errorMessage.value = '';
	isLoadingLyrics.value = true;
	isLoadingConversion.value = false; // Reset conversion state
	conversionProgress.value = '';

	try {
		const lyricsData = await getLyrics(songResult.id);
		isLoadingLyrics.value = false;

		if (lyricsData) {
			selectedSong.value.instrumental = lyricsData.instrumental;
			// Add to history immediately, watcher will update lyrics later if applicable
			addToHistory(selectedSong.value, lyricsData.instrumental);

			if (lyricsData.instrumental) {
				console.log("Track is instrumental:", songResult.trackName);
				processedLyrics.value = null; // Ensure lyrics state is clear
			} else if (lyricsData.plainLyrics) {
				// --- Call the NEW chunked/streaming conversion function ---
				await convertChineseLyrics(lyricsData.plainLyrics);
				// History was added above, watcher handles final lyrics update
			} else {
				console.log("No plain lyrics found for:", songResult.trackName);
				processedLyrics.value = null;
				errorMessage.value = 'Lyrics text not found for this song.';
				// History already added
			}
		} else {
			processedLyrics.value = null;
			if (!errorMessage.value) { // Don't overwrite specific fetch error
				errorMessage.value = 'Could not retrieve lyrics data.';
			}
			// Add to history even if lyrics fetch failed
			addToHistory(selectedSong.value, false); // Assume not instrumental if fetch failed
		}

	} catch (error) {
		console.error("Error during song selection processing:", error);
		errorMessage.value = `An error occurred selecting the song: ${error.message}`;
		isLoadingLyrics.value = false;
		isLoadingConversion.value = false;
		conversionProgress.value = '';
		processedLyrics.value = null;
		if (selectedSong.value) { // Only attempt history add if we have song data
			addToHistory(selectedSong.value, selectedSong.value?.instrumental ?? false);
		}
	}
}

// --- NEW: Refresh Lyrics Function ---
async function refreshLyrics() {
	if (!selectedSong.value || isLoadingLyrics.value || isLoadingConversion.value) {
		return; // Don't refresh if nothing selected or already loading
	}

	console.log("Refreshing lyrics for:", selectedSong.value.trackName);
	const songToRefresh = selectedSong.value; // Keep reference

	// Reset states for refresh
	processedLyrics.value = null;
	errorMessage.value = '';
	isLoadingLyrics.value = true;
	isLoadingConversion.value = false;
	conversionProgress.value = '';

	try {
		const lyricsData = await getLyrics(songToRefresh.id);
		isLoadingLyrics.value = false;

		if (lyricsData) {
			// Update instrumental status on the selected song ref directly
			selectedSong.value.instrumental = lyricsData.instrumental;

			// Re-find in history and update instrumental flag THERE too
			const historyIndex = searchHistory.value.findIndex(item => item.id === songToRefresh.id);
			if (historyIndex > -1) {
				// Create new object to ensure reactivity triggers save
				const updatedHistoryItem = { ...searchHistory.value[historyIndex], isInstrumental: lyricsData.instrumental };
				searchHistory.value.splice(historyIndex, 1, updatedHistoryItem);
			}

			if (lyricsData.instrumental) {
				console.log("Track is now instrumental after refresh:", songToRefresh.trackName);
				processedLyrics.value = null;
			} else if (lyricsData.plainLyrics) {
				// Trigger conversion again - the watcher will handle updating history entry
				await convertChineseLyrics(lyricsData.plainLyrics);
			} else {
				console.log("No plain lyrics found on refresh for:", songToRefresh.trackName);
				processedLyrics.value = null;
				errorMessage.value = 'Lyrics text not found for this song (refresh).';
			}
		} else {
			processedLyrics.value = null;
			if (!errorMessage.value) {
				errorMessage.value = 'Could not retrieve lyrics data (refresh).';
			}
		}

	} catch (error) {
		console.error("Error during lyrics refresh:", error);
		errorMessage.value = `An error occurred refreshing lyrics: ${error.message}`;
		isLoadingLyrics.value = false;
		isLoadingConversion.value = false;
		conversionProgress.value = '';
		processedLyrics.value = null;
	}
}


function goBackToSearch() {
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchResults.value = []; // Also clear search results when going back
}

function selectFromHistory(historyItem) {
	if (isLoadingLyrics.value || isLoadingConversion.value || isLoadingSearch.value) {
		return;
	}
	console.log("Selecting from history:", historyItem.trackName);
	selectedSong.value = {
		id: historyItem.id,
		trackName: historyItem.trackName,
		artistName: historyItem.artistName,
		albumName: historyItem.albumName,
		duration: historyItem.duration,
		instrumental: historyItem.isInstrumental
	};
	try {
		processedLyrics.value = historyItem.processedLyricsData
			? structuredClone(historyItem.processedLyricsData)
			: null;
	} catch (e) {
		console.warn("structuredClone failed for history, using JSON fallback.", e);
		try {
			processedLyrics.value = historyItem.processedLyricsData
				? JSON.parse(JSON.stringify(historyItem.processedLyricsData))
				: null;
		} catch (jsonError) {
			console.error("Failed to deep copy history lyrics via JSON.", jsonError);
			processedLyrics.value = null;
			errorMessage.value = "Failed to load lyrics from history.";
		}
	}
	searchResults.value = [];
	errorMessage.value = '';
	// Move selected history item to the top
	const index = searchHistory.value.findIndex(item => item.id === historyItem.id);
	if (index > -1) {
		const itemToMove = searchHistory.value.splice(index, 1)[0];
		searchHistory.value.unshift(itemToMove);
	}
}

// --- NEW: Remove Single History Item ---
function removeHistoryItem(index) {
	if (index >= 0 && index < searchHistory.value.length) {
		searchHistory.value.splice(index, 1);
		// History watcher will handle saving to localStorage
	}
}

function clearHistory() {
	searchHistory.value = [];
}


// --- Helper Functions ---
function formatDuration(seconds) {
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = Math.floor(seconds % 60);
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// Modified addToHistory - Respects MAX_HISTORY
function addToHistory(songData, isInstrumental) {
	if (!songData || songData.id === undefined || songData.id === null) {
		console.warn("Attempted to add invalid song stub to history:", songData);
		return;
	}

	const existingIndex = searchHistory.value.findIndex(item => item.id === songData.id);

	let entryData;
	if (existingIndex > -1) {
		entryData = searchHistory.value.splice(existingIndex, 1)[0];
		entryData.isInstrumental = isInstrumental;
		entryData.processedLyricsData = null; // Clear old lyrics, watcher adds new ones
	} else {
		entryData = {
			id: songData.id,
			trackName: songData.trackName,
			artistName: songData.artistName,
			albumName: songData.albumName,
			duration: songData.duration,
			processedLyricsData: null,
			isInstrumental: isInstrumental
		};
	}

	searchHistory.value.unshift(entryData);

	if (searchHistory.value.length > MAX_HISTORY) {
		searchHistory.value.pop();
	}
}


// --- Lifecycle & Persistence ---
onMounted(() => {
	// Check for URL parameter first
	const urlParams = new URLSearchParams(window.location.search);
	const keyFromUrl = urlParams.get('gemini_key');
	let keyLoaded = false;

	if (keyFromUrl) {
		console.log("Found Gemini key in URL parameter.");
		geminiApiKey.value = keyFromUrl;
		showApiKeyInput.value = true; // Show input if loaded from URL
		keyLoaded = true;
		// Optional: Clean the URL
		try {
			const nextURL = new URL(window.location);
			nextURL.searchParams.delete('gemini_key');
			history.replaceState(null, '', nextURL.toString());
		} catch (e) {
			console.warn("Could not remove key from URL history.", e);
		}
	}

	// THEN check localStorage if not loaded from URL
	if (!keyLoaded) {
		const storedKey = localStorage.getItem('geminiApiKey');
		if (storedKey) {
			geminiApiKey.value = storedKey;
			keyLoaded = true; // Mark as loaded even from storage
			// Keep showApiKeyInput as false unless key is loaded from URL
		}
	}

	// Load history (existing logic)
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) {
		try {
			const parsedHistory = JSON.parse(storedHistory);
			if (Array.isArray(parsedHistory)) {
				// Validate each history item more carefully on load
				searchHistory.value = parsedHistory.filter(item =>
					item && typeof item.id === 'number' &&
					typeof item.trackName === 'string' && item.trackName &&
					typeof item.artistName === 'string' && item.artistName &&
					(item.albumName === null || typeof item.albumName === 'string') &&
					typeof item.duration === 'number' && item.duration >= 0 &&
					typeof item.isInstrumental === 'boolean' &&
					(item.processedLyricsData === null || (typeof item.processedLyricsData === 'object' && item.processedLyricsData.lines !== undefined))
				).slice(0, MAX_HISTORY); // Enforce max history size on load too
			} else {
				console.warn("Stored history is not an array. Resetting.");
				localStorage.removeItem('karaokeSearchHistory');
			}
		} catch (e) {
			console.error("Failed to parse search history from localStorage:", e);
			localStorage.removeItem('karaokeSearchHistory');
		}
	}
});

// Watchers for persistence
watch(geminiApiKey, (newKey) => {
	// Only save to localStorage if the key is not empty
	if (newKey) {
		localStorage.setItem('geminiApiKey', newKey);
	} else {
		localStorage.removeItem('geminiApiKey'); // Remove if cleared
	}
});

// Watcher to save history to localStorage
watch(searchHistory, (newHistory) => {
	try {
		localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory));
	} catch (e) {
		console.error("Failed to save search history to localStorage:", e);
	}
}, { deep: true });

// --- Watcher: Update History Entry When Conversion Finishes ---
watch([isLoadingConversion, errorMessage], ([loading, errorMsg], [prevLoading, prevErrorMsg]) => {
	if (prevLoading && !loading && selectedSong.value && !selectedSong.value.instrumental) {
		const historyIndex = searchHistory.value.findIndex(item => item.id === selectedSong.value.id);
		if (historyIndex > -1) {
			let lyricsToStore = null;
			let success = false;

			if (processedLyrics.value && processedLyrics.value.lines && processedLyrics.value.lines.length > 0) {
				const isConversionError = errorMsg && (errorMsg.toLowerCase().includes("error during conversion") || errorMsg.toLowerCase().includes("gemini api error") || errorMsg.toLowerCase().includes("failed to parse") || errorMsg.toLowerCase().includes("blocked"));

				if (!isConversionError) {
					try {
						lyricsToStore = structuredClone(processedLyrics.value);
						success = true;
					} catch (cloneError) {
						console.warn("structuredClone failed for history update, trying JSON fallback.", cloneError);
						try {
							lyricsToStore = JSON.parse(JSON.stringify(processedLyrics.value));
							success = true;
						} catch (jsonError) {
							console.error("Failed to clone final lyrics for history via JSON:", jsonError);
						}
					}
				} else {
					// console.log("Skipping history lyrics update due to conversion error message present:", errorMsg);
				}
			} else {
				// console.log("Skipping history lyrics update as final lyrics are empty/null.");
			}

			const updatedEntry = {
				...searchHistory.value[historyIndex],
				processedLyricsData: lyricsToStore,
				isInstrumental: false // Ensure instrumental is false if we stored lyrics
			};
			searchHistory.value.splice(historyIndex, 1, updatedEntry);
			// console.log(`History updated for ${selectedSong.value.trackName}. Lyrics stored: ${success}`);

		} else {
			// console.warn("Attempted to update history on conversion end, but song not found in history array:", selectedSong.value?.trackName);
		}
	}
});

</script>

<style>
/* Base Styles - Slightly adjusted for mobile-first thinking */
:root {
	--primary-color: #007bff;
	--primary-hover-color: #0056b3;
	--danger-color: #dc3545;
	--danger-hover-color: #a71d2a;
	--light-gray: #eee;
	--medium-gray: #ccc;
	--dark-gray: #999;
	--text-color: #333;
	--text-muted: #555;
	--text-light: #777;
	--bg-color: #f9f9f9;
	--content-bg: #fff;
	--error-bg: #f2dede;
	--error-border: #ebccd1;
	--error-text: #d9534f;
	--loading-bg: #eef;
	--api-key-bg: #fff0f0;
	--api-key-border: #fcc;
	--font-size-base: 16px;
	/* Base for scaling */
	--font-size-small: 0.875rem;
	/* 14px */
	--font-size-smaller: 0.75rem;
	/* 12px */
	--font-size-large: 1.125rem;
	/* 18px */
	--font-size-xl: 1.25rem;
	/* 20px */
	--font-size-xxl: 1.5rem;
	/* 24px */
}

html {
	box-sizing: border-box;
}

*,
*:before,
*:after {
	box-sizing: inherit;
}

body {
	font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol";
	font-size: var(--font-size-base);
	line-height: 1.6;
	color: var(--text-color);
	background-color: #e9eef2;
	/* Slightly off-white background for body */
	margin: 0;
	padding: 0;
	-webkit-font-smoothing: antialiased;
	-moz-osx-font-smoothing: grayscale;
}

.karaoke-app {
	width: 90svw;
	max-width: 800px;
	/* Max width on larger screens */
	margin: 0 auto;
	/* Reduced top/bottom margin */
	padding: 15px;
	/* Reduced padding */
	border: 1px solid var(--medium-gray);
	border-radius: 8px;
	background-color: var(--bg-color);
	box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
}

h1,
h2,
h3 {
	text-align: center;
	color: var(--text-color);
	margin-top: 0;
	/* Remove default top margin */
}

h1 {
	font-size: var(--font-size-xxl);
	margin-bottom: 0.7em;
}

h2 {
	font-size: var(--font-size-xl);
	margin-bottom: 0.6em;
}

h3 {
	font-size: var(--font-size-large);
	margin-bottom: 0.5em;
	font-weight: normal;
	color: var(--text-muted);
}


/* API Key Toggle & Section */
.api-key-toggle {
	text-align: center;
	margin-bottom: 15px;
}

.toggle-api-key-button {
	background: none;
	border: 1px solid var(--medium-gray);
	color: var(--text-muted);
	padding: 6px 12px;
	font-size: var(--font-size-small);
	border-radius: 4px;
	cursor: pointer;
	transition: background-color 0.2s, color 0.2s;
}

.toggle-api-key-button:hover {
	background-color: var(--light-gray);
	color: var(--text-color);
}

.api-key-section {
	margin-bottom: 20px;
	background-color: var(--api-key-bg);
	padding: 15px;
	border: 1px solid var(--api-key-border);
	border-radius: 4px;
	display: flex;
	flex-direction: column;
}

.api-key-section label {
	margin-bottom: 5px;
	/* Space below label */
	font-weight: bold;
	display: block;
	/* Ensure label is on its own line */
}

.api-key-section input {
	padding: 10px;
	/* Slightly larger padding for easier tap */
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	width: 100%;
	/* Full width */
	font-size: 1rem;
	/* Match base font size */
}

.api-key-notice {
	font-size: var(--font-size-smaller);
	color: var(--text-muted);
	margin-top: 10px;
	/* Increased margin */
	line-height: 1.4;
}

/* Search Section */
.search-section {
	display: flex;
	flex-direction: column;
	/* Stack vertically by default */
	margin-bottom: 20px;
}

.search-section input {
	padding: 12px;
	/* Larger padding */
	border: 1px solid var(--medium-gray);
	border-radius: 4px;
	/* Rounded corners */
	font-size: 1rem;
	margin-bottom: 10px;
	/* Space between input and button */
	width: 100%;
	/* Full width */
	-webkit-appearance: none;
	/* Prevent iOS styling */
}

.search-section button {
	padding: 12px 15px;
	/* Matching padding */
	border: 1px solid var(--primary-color);
	background-color: var(--primary-color);
	color: white;
	border-radius: 4px;
	/* Rounded corners */
	cursor: pointer;
	transition: background-color 0.2s;
	font-size: 1rem;
	width: 100%;
	/* Full width */
}

.search-section button:hover:not(:disabled) {
	background-color: var(--primary-hover-color);
}

.search-section button:disabled {
	background-color: #aaa;
	border-color: var(--dark-gray);
	cursor: not-allowed;
}

/* Loading / Error Messages */
.loading,
.error {
	text-align: center;
	padding: 15px;
	border-radius: 4px;
	margin-bottom: 15px;
	font-size: var(--font-size-base);
}

.loading {
	color: var(--text-muted);
	background-color: var(--loading-bg);
}

.error {
	color: var(--error-text);
	background-color: var(--error-bg);
	border: 1px solid var(--error-border);
	white-space: pre-wrap;
	/* Preserve line breaks */
}

/* Search Results / History */
.search-results,
.search-history {
	margin-top: 25px;
	margin-bottom: 20px;
	border-top: 1px solid var(--light-gray);
	padding-top: 20px;
}

.search-results h2,
.search-history h2 {
	margin-bottom: 15px;
	text-align: left;
	/* Align left on mobile */
}

.search-results ul,
.search-history ul {
	list-style: none;
	padding: 0;
	margin: 0;
}

.search-results li,
.search-history li.history-item {
	margin-bottom: 10px;
	/* Increased spacing */
}

.search-history li.history-item {
	display: flex;
	align-items: center;
}

.search-results button,
.search-history button.history-select-button {
	background: none;
	border: none;
	color: var(--primary-color);
	text-decoration: none;
	/* Remove underline for cleaner look */
	cursor: pointer;
	padding: 8px 5px;
	/* Increased padding for tap area */
	text-align: left;
	font-size: 1rem;
	/* Match base font size */
	border-radius: 3px;
	flex-grow: 1;
	line-height: 1.4;
	/* Improve readability */
	display: block;
	/* Ensure it takes width */
	width: calc(100% - 45px);
	/* Adjust width to leave space for remove btn */
}

.search-results button:hover:not(:disabled),
.search-history button.history-select-button:hover:not(:disabled) {
	color: var(--primary-hover-color);
	background-color: #e9ecef;
}

.search-results button:disabled,
.search-history button.history-select-button:disabled,
.search-history button.history-remove-button:disabled {
	color: var(--dark-gray);
	text-decoration: none;
	cursor: not-allowed;
	background-color: transparent;
}

button.history-remove-button {
	background: none;
	border: 1px solid transparent;
	color: var(--danger-color);
	cursor: pointer;
	padding: 5px 10px;
	/* Adjusted padding */
	font-size: 1.3em;
	/* Larger 'X' */
	font-weight: normal;
	line-height: 1;
	margin-left: 10px;
	border-radius: 50%;
	flex-shrink: 0;
	transition: background-color 0.2s, border-color 0.2s, color 0.2s;
	width: 35px;
	/* Fixed width */
	height: 35px;
	/* Fixed height */
	display: flex;
	align-items: center;
	justify-content: center;
}

button.history-remove-button:hover:not(:disabled) {
	color: var(--danger-hover-color);
	background-color: #f8d7da;
}

.clear-history-button {
	background: none;
	border: none;
	color: var(--danger-color);
	text-decoration: underline;
	cursor: pointer;
	padding: 8px 5px;
	text-align: left;
	font-size: var(--font-size-small);
	margin-top: 15px;
	display: inline-block;
}

.clear-history-button:hover {
	color: var(--danger-hover-color);
}

/* Lyrics Display */
.lyrics-display {
	margin-top: 25px;
	border-top: 1px solid var(--light-gray);
	padding-top: 15px;
	/* Reduced padding */
	position: relative;
}

.song-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 15px;
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display p {
	text-align: left;
	margin-right: 0;
	/* Override potential browser defaults */
	margin-left: 0;
}

.lyrics-display h2 {
	margin-bottom: 0.2em;
	font-size: var(--font-size-xl);
	/* Adjusted size */
	line-height: 1.3;
}

.lyrics-display h3 {
	margin-top: 0;
	margin-bottom: 0.5em;
	color: var(--text-muted);
	font-weight: normal;
	font-size: var(--font-size-large);
	/* Adjusted size */
}

.lyrics-display p em {
	color: var(--text-light);
	font-size: var(--font-size-small);
	/* Adjusted size */
	display: block;
	margin-bottom: 15px;
	/* Reduced margin */
}

.back-button,
.refresh-button {
	display: inline-block;
	background: var(--light-gray);
	border: 1px solid var(--medium-gray);
	padding: 8px 14px;
	/* Slightly larger padding */
	border-radius: 4px;
	cursor: pointer;
	font-size: var(--font-size-small);
	/* Smaller text on buttons */
	color: var(--text-color);
	transition: background-color 0.2s, border-color 0.2s;
	white-space: nowrap;
	/* Prevent wrapping */
}

.back-button:hover:not(:disabled),
.refresh-button:hover:not(:disabled) {
	background: #ddd;
	border-color: #bbb;
}

.back-button:disabled,
.refresh-button:disabled {
	background: #f0f0f0;
	border-color: #ddd;
	color: var(--dark-gray);
	cursor: not-allowed;
}

.lyrics-content {
	margin-top: 15px;
	line-height: 1.8;
	/* Keep generous line height */
	font-size: var(--font-size-base);
	/* Base lyric size */
	background: var(--content-bg);
	padding: 15px;
	/* Adjusted padding */
	border-radius: 4px;
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
	min-height: 100px;
	overflow-wrap: break-word;
	/* Essential for wrapping long lines */
	-webkit-overflow-scrolling: touch;
	/* Smooth scrolling on iOS */
}

.lyrics-plain {
	white-space: pre-wrap;
	text-align: left;
}

.lyrics-plain p {
	margin: 0 0 0.6em 0;
	/* Reset horizontal margin */
	text-align: left;
	min-height: 1.2em;
	/* Ensure empty lines take space */
	font-size: var(--font-size-large);
	/* Slightly larger for plain lyrics */
}

.lyrics-plain p:empty::before {
	content: '\00a0';
	/* Non-breaking space */
	display: inline-block;
}

/* Chinese Lyrics Specific Styles */
.lyrics-chinese {
	text-align: left;
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 0.75em;
	/* Spacing between lines */
	display: flex;
	flex-wrap: wrap;
	/* Allow wrapping */
	align-items: flex-start;
	/* Align items to the top */
	text-align: left;
	min-height: 2.8em;
	/* Ensure enough height for char+pinyin */
	position: relative;
	/* For singer tag positioning if needed */
}

.lyrics-chinese .lyrics-line:last-child {
	margin-bottom: 0;
}

.singer-tag {
	flex-shrink: 0;
	/* Removed text-align: right */
	padding-right: 0.6em;
	margin-right: 0.4em;
	font-weight: bold;
	color: var(--text-light);
	/* Make it slightly less prominent */
	font-size: var(--font-size-smaller);
	/* Smaller tag */
	white-space: nowrap;
	line-height: 1.4;
	/* Match line height */
	padding-top: 0.2em;
	/* Align better with pinyin */
	align-self: flex-start;
	max-width: 100px;
	/* Limit width */
	overflow: hidden;
	text-overflow: ellipsis;
	display: inline-block;
	/* Treat as inline block */
	vertical-align: top;
	/* Align with top of char/pinyin block */
}

.char-pinyin-pair {
	display: inline-flex;
	flex-direction: column;
	align-items: center;
	margin: 0 0.1em 0.7em 0;
	/* Reduced horizontal margin, increased bottom */
	min-width: 1.8em;
	/* Ensure minimum width */
	text-align: center;
	vertical-align: top;
	position: relative;
	padding-top: 1.2em;
	/* Space for pinyin */
}

.pinyin {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	text-align: center;
	font-size: 0.65em;
	/* Relative to char size */
	color: var(--text-muted);
	height: 1.2em;
	/* Pinyin line height */
	line-height: 1.1;
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: clip;
	/* Clip overflowing pinyin */
	font-family: inherit;
	min-width: 1px;
	padding: 0 1px;
	/* Small padding to prevent clipping */
}

.pinyin:empty::before {
	content: '\00a0';
	/* Non-breaking space */
}

.char {
	font-size: 1.125rem;
	/* 18px char size */
	line-height: 1.3;
	/* Character line height */
	display: block;
	color: #111;
	/* Slightly darker char */
	min-width: 1px;
	font-family: 'Noto Sans SC', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, sans-serif;
}

.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before {
	content: '\00a0';
	/* Non-breaking space */
}

/* Style for instrumental/no lyrics messages */
.lyrics-display>div>p>i {
	display: block;
	text-align: center;
	font-size: var(--font-size-large);
	color: var(--text-muted);
	margin-top: 25px;
}

/* --- Media Queries for Responsiveness --- */

/* Larger Phones / Tablets (Example: 768px) */
@media (min-width: 768px) {
	.karaoke-app {
		padding: 20px;
		/* Restore some padding */
		margin: 20px auto;
	}

	h1 {
		font-size: 2rem;
	}

	/* 32px */
	.search-section {
		flex-direction: row;
		/* Side-by-side layout */
	}

	.search-section input {
		flex-grow: 1;
		margin-bottom: 0;
		/* Remove bottom margin */
		margin-right: -1px;
		/* Overlap border */
		border-radius: 4px 0 0 4px;
		/* Adjust border radius */
		width: auto;
		/* Reset width */
	}

	.search-section button {
		border-radius: 0 4px 4px 0;
		/* Adjust border radius */
		width: auto;
		/* Reset width */
		flex-shrink: 0;
		/* Prevent button shrinking */
	}

	.api-key-section {
		flex-direction: row;
		/* Layout horizontally */
		align-items: center;
	}

	.api-key-section label {
		margin-bottom: 0;
		margin-right: 10px;
		display: inline-block;
		/* Inline label */
	}

	.api-key-section input {
		width: auto;
		/* Auto width */
		min-width: 300px;
		/* Minimum width */
		margin-right: 10px;
	}

	.api-key-notice {
		margin-top: 0;
		flex: 1;
		/* Allow notice to take remaining space */
		text-align: left;
	}

	.lyrics-content {
		padding: 20px;
		/* Restore padding */
	}

	.char {
		font-size: 1.25rem;
		/* 20px on larger screens */
	}

	.pinyin {
		font-size: 0.6em;
		/* Adjust pinyin size relative to larger char */
	}
}

/* Smaller phone specific adjustments (Example: 400px) */
@media (max-width: 400px) {
	h1 {
		font-size: var(--font-size-xl);
	}

	/* Further reduce H1 */
	.lyrics-display h2 {
		font-size: var(--font-size-large);
	}

	/* Reduce song title size */
	.lyrics-display h3 {
		font-size: var(--font-size-base);
	}

	/* Reduce artist size */
	.char {
		font-size: 1rem;
		/* 16px on very small screens */
	}

	.pinyin {
		font-size: 0.7em;
		/* Adjust pinyin size relative to char */
	}

	.char-pinyin-pair {
		min-width: 1.8em;
		/* Slightly reduce min-width */
		margin-bottom: 0.6em;
		/* Adjust spacing */
	}

	.back-button,
	.refresh-button {
		padding: 6px 10px;
		/* Slightly smaller buttons */
	}

	.search-results button,
	.search-history button.history-select-button {
		font-size: 0.95rem;
		/* Slightly smaller result text */
	}

	button.history-remove-button {
		font-size: 1.2em;
		width: 32px;
		height: 32px;
	}
}
</style>