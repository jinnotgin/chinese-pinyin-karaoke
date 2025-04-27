<template>
	<div class="karaoke-app">
		<h1>Chinese Karaoke Lyrics</h1>

		<!-- API Key Input -->
		<div class="api-key-section">
			<label for="gemini-key">Gemini API Key:</label>
			<input id="gemini-key" type="password" v-model="geminiApiKey" placeholder="Enter your Gemini API Key" />
			<p class="api-key-notice">
				Your API key is stored locally in your browser's localStorage and is
				never sent anywhere except directly to Google's API. (URL parameter can override on load).
			</p>
		</div>

		<!-- Search Section -->
		<div class="search-section">
			<input type="text" v-model="searchQuery" @keyup.enter="handleSearch"
				placeholder="Search for a song (e.g., 月亮代表我的心 Teresa Teng)" />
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
				<button @click="goBackToSearch" class="back-button">← Back to Search Results</button>
				<button @click="refreshLyrics" class="refresh-button" :disabled="isLoadingLyrics || isLoadingConversion">
					↻ Refresh Lyrics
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
import { ref, onMounted, watch } from 'vue'; // Removed nextTick as it wasn't actively used

// --- Reactive State ---
const geminiApiKey = ref('');
const searchQuery = ref('');
const searchResults = ref([]);
const selectedSong = ref(null);
// Initialize processedLyrics: { isChinese: boolean, lines: Array<{ singerTag: string|null, items: Array<{ char: string, pinyin: string|null }>, originalText?: string }> }
const processedLyrics = ref(null);
const searchHistory = ref([]);

const isLoadingSearch = ref(false);
const isLoadingLyrics = ref(false);
const isLoadingConversion = ref(false);
const conversionProgress = ref(''); // For streaming progress feedback
const errorMessage = ref('');

// --- Constants ---
const LRCLIB_BASE_URL = 'https://lrclib.net';
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent';
const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const MAX_HISTORY = 20; // <--- Changed history limit
const API_INPUT_CHUNK_SIZE = 20; // Number of lines to send per API call


// Gemini JSON Schema (Ensure it matches the prompt instructions exactly)
const GEMINI_LYRICS_SCHEMA = {
	type: "OBJECT", properties: { lines: { type: "ARRAY", description: "An array where each element represents a line from the original lyrics chunk.", items: { type: "OBJECT", description: "Represents a single line with its singer tag (if any), characters, and corresponding pinyin.", properties: { singerTag: { type: "STRING", nullable: true, description: "The identified singer/speaker tag (e.g., '[MALE]', '[DUET]', '[John]:') found EXACTLY at the beginning of the line, including brackets and any trailing colon. Should be null if no such tag is detected at the very start." }, chars: { type: "ARRAY", description: "An array of single characters (Simplified Chinese or original non-Chinese) for the *lyric portion* of the line (excluding the singer tag). Preserve original case for non-Chinese. Each element must be a single character string.", items: { type: "STRING" } }, pinyins: { type: "ARRAY", description: "An array of Hanyu Pinyin strings (with tone marks) corresponding to the characters in the 'chars' array. Use null for non-Chinese characters or punctuation/symbols. This array MUST have the same length as the 'chars' array.", items: { type: "STRING", nullable: true } } }, required: ["singerTag", "chars", "pinyins"] } } }, required: ["lines"]
};


// --- API Functions ---

async function searchSongs(query) {
	// ... (keep existing searchSongs function)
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
	// ... (keep existing getLyrics function)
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
	// ... (keep existing transformRawLineData function)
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
	// ... (keep existing streamProcessLyricsChunk function)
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

	const prompt = `
    Analyze the following chunk of song lyrics line by line. Your output MUST be ONLY the JSON object matching the schema.
    For each line in this chunk:
    1. Identify Tag: Check if the line starts EXACTLY with a tag enclosed in square brackets (e.g., '[MALE]:', '[DUET]', '[背景]'). It might include a colon.
    2. Extract Tag: If a starting tag is found, extract it fully (including brackets and any trailing colon) into 'singerTag'. The rest of the line is the lyric content.
    3. No Tag: If no starting tag is found, set 'singerTag' to null. The entire line is the lyric content.
    4. Process Lyric Content:
       a. Create 'chars' array: For each character in the lyric content:
          - If it's a Chinese character, rewrite it as Simplified Chinese. (e.g. 龍 -> 龙, 車 -> 车)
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
	// ... (keep existing convertChineseLyrics function - logic remains same)
	if (!geminiApiKey.value) {
		errorMessage.value = "Please enter your Gemini API Key to process Chinese lyrics.";
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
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
					continue;
				}

				conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;

				await new Promise((resolve, reject) => {
					const handleNewLines = (newLines) => {
						if (processedLyrics.value?.lines) {
							processedLyrics.value.lines = processedLyrics.value.lines.concat(newLines);
							totalLinesProcessed += newLines.length;
							conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
							setTimeout(() => {
								if (isLoadingConversion.value) {
									conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
								}
							}, 50);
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
			setTimeout(() => { if (!isLoadingConversion.value) conversionProgress.value = ''; }, 4000);

			if (overallError && (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0)) {
				console.warn("Conversion failed, falling back to plain text display.");
				processedLyrics.value = {
					isChinese: false,
					lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
				};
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
	// ... (keep existing handleSearch function)
	searchResults.value = [];
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchSongs(searchQuery.value);
}

async function selectSong(songResult) {
	// ... (Mostly the same, calls new convertChineseLyrics)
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
	// ... (keep existing goBackToSearch function)
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
	searchResults.value = []; // Also clear search results when going back
}

function selectFromHistory(historyItem) {
	// ... (keep existing selectFromHistory function, using structuredClone)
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
	// ... (keep existing clearHistory function)
	searchHistory.value = [];
}


// --- Helper Functions ---
function formatDuration(seconds) {
	// ... (keep existing formatDuration function)
	if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) return '0:00';
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = Math.floor(seconds % 60);
	return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// Modified addToHistory - Respects MAX_HISTORY (now 20)
function addToHistory(songData, isInstrumental) {
	// ... (keep existing addToHistory function, MAX_HISTORY constant updated)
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
	// --- NEW: Check for URL parameter first ---
	const urlParams = new URLSearchParams(window.location.search);
	const keyFromUrl = urlParams.get('gemini_key');
	let keyLoaded = false;

	if (keyFromUrl) {
		console.log("Found Gemini key in URL parameter.");
		geminiApiKey.value = keyFromUrl;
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

	// --- THEN check localStorage if not loaded from URL ---
	if (!keyLoaded) {
		const storedKey = localStorage.getItem('geminiApiKey');
		if (storedKey) {
			geminiApiKey.value = storedKey;
			keyLoaded = true; // Mark as loaded even from storage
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
	// Only save to localStorage if the key is not empty (prevent saving initial empty state)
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
	// ... (keep existing watcher - logic remains same)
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
				isInstrumental: false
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
/* Styles remain exactly the same as before, but with additions/adjustments */
.karaoke-app {
	font-family: sans-serif;
	max-width: 800px;
	margin: 20px auto;
	padding: 20px;
	border: 1px solid #ccc;
	border-radius: 8px;
	background-color: #f9f9f9;
}

h1,
h2,
h3 {
	text-align: center;
	color: #333;
}

/* API Key */
.api-key-section {
	margin-bottom: 20px;
	background-color: #fff0f0;
	padding: 15px;
	border: 1px solid #fcc;
	border-radius: 4px;
}

.api-key-section label {
	margin-right: 10px;
	font-weight: bold;
}

.api-key-section input {
	padding: 8px;
	border: 1px solid #ccc;
	border-radius: 4px;
	min-width: 300px;
	margin-right: 10px;
}

.api-key-notice {
	font-size: 0.85em;
	color: #555;
	margin-top: 8px;
}

/* Search */
.search-section {
	display: flex;
	margin-bottom: 20px;
}

.search-section input {
	flex-grow: 1;
	padding: 10px;
	border: 1px solid #ccc;
	border-radius: 4px 0 0 4px;
	font-size: 1em;
}

.search-section button {
	padding: 10px 15px;
	border: 1px solid #007bff;
	background-color: #007bff;
	color: white;
	border-radius: 0 4px 4px 0;
	cursor: pointer;
	transition: background-color 0.2s;
	font-size: 1em;
}

.search-section button:hover:not(:disabled) {
	background-color: #0056b3;
}

.search-section button:disabled {
	background-color: #aaa;
	border-color: #999;
	cursor: not-allowed;
}

/* Loading / Error */
.loading {
	text-align: center;
	padding: 15px;
	color: #555;
	font-style: italic;
	background-color: #eef;
	border-radius: 4px;
	margin-bottom: 15px;
}

.error {
	text-align: center;
	padding: 15px;
	color: #d9534f;
	background-color: #f2dede;
	border: 1px solid #ebccd1;
	border-radius: 4px;
	margin-bottom: 15px;
	white-space: pre-wrap;
}

/* Search Results / History */
.search-results,
.search-history {
	margin-top: 25px;
	margin-bottom: 20px;
	border-top: 1px solid #eee;
	padding-top: 20px;
}

.search-results h2,
.search-history h2 {
	margin-bottom: 15px;
}

.search-results ul,
.search-history ul {
	list-style: none;
	padding: 0;
}

.search-results li {
	/* Search results only */
	margin-bottom: 8px;
}

.search-history li.history-item {
	/* History item specific styling */
	display: flex;
	/* Use flex to align select and remove buttons */
	align-items: center;
	/* Vertically center buttons */
	margin-bottom: 8px;
}

.search-results button,
/* Button for search results */
.search-history button.history-select-button

/* Button for selecting history item */
	{
	background: none;
	border: none;
	color: #007bff;
	text-decoration: underline;
	cursor: pointer;
	padding: 5px;
	text-align: left;
	font-size: 1em;
	border-radius: 3px;
	flex-grow: 1;
	/* Allow select button to take available space */
	/* Remove width: 100% */
}

.search-results button:hover:not(:disabled),
.search-history button.history-select-button:hover:not(:disabled) {
	color: #0056b3;
	background-color: #e9ecef;
}

.search-results button:disabled,
.search-history button.history-select-button:disabled,
.search-history button.history-remove-button:disabled {
	/* Include remove button disabled state */
	color: #999;
	text-decoration: none;
	cursor: not-allowed;
	background-color: transparent;
}

button.history-remove-button {
	/* Style for remove button 'X' */
	background: none;
	border: 1px solid transparent;
	/* Add transparent border for consistent size */
	color: #dc3545;
	/* Red color */
	cursor: pointer;
	padding: 3px 8px;
	/* Adjust padding */
	font-size: 1.1em;
	/* Slightly larger X */
	font-weight: bold;
	line-height: 1;
	/* Ensure tight line height */
	margin-left: 10px;
	/* Space between select and remove */
	border-radius: 50%;
	/* Make it roundish */
	flex-shrink: 0;
	/* Prevent shrinking */
	transition: background-color 0.2s, border-color 0.2s;
}

button.history-remove-button:hover:not(:disabled) {
	color: #a71d2a;
	/* Darker red on hover */
	background-color: #f8d7da;
	/* Light red background */
	border-color: #f5c6cb;
}


.clear-history-button {
	background: none;
	border: none;
	color: #dc3545;
	text-decoration: underline;
	cursor: pointer;
	padding: 8px 5px;
	text-align: left;
	font-size: 0.9em;
	margin-top: 15px;
	display: inline-block;
	width: auto;
}

.clear-history-button:hover {
	color: #a71d2a;
}


/* Lyrics Display */
.lyrics-display {
	margin-top: 25px;
	border-top: 1px solid #eee;
	padding-top: 20px;
	position: relative;
}

.song-header {
	/* Container for Back and Refresh buttons */
	display: flex;
	justify-content: space-between;
	/* Put buttons on opposite ends */
	align-items: center;
	margin-bottom: 15px;
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display p {
	text-align: left;
}

.lyrics-display h2 {
	margin-bottom: 0;
	font-size: 1.8em;
}

.lyrics-display h3 {
	margin-top: 5px;
	margin-bottom: 5px;
	color: #555;
	font-weight: normal;
	font-size: 1.3em;
}

.lyrics-display p em {
	color: #777;
	font-size: 0.9em;
	display: block;
	margin-bottom: 20px;
}

.back-button,
.refresh-button {
	/* Shared styles for buttons */
	display: inline-block;
	background: #eee;
	border: 1px solid #ccc;
	padding: 6px 12px;
	border-radius: 4px;
	cursor: pointer;
	font-size: 0.9em;
	color: #333;
	transition: background-color 0.2s, border-color 0.2s;
}

.back-button:hover:not(:disabled),
.refresh-button:hover:not(:disabled) {
	background: #ddd;
	border-color: #bbb;
}

.back-button:disabled,
.refresh-button:disabled {
	/* Shared disabled state */
	background: #f0f0f0;
	border-color: #ddd;
	color: #999;
	cursor: not-allowed;
}

/* .refresh-button Specifics (if any needed beyond shared) */
.refresh-button {
	/* No specific overrides needed now */
}


.lyrics-content {
	margin-top: 15px;
	line-height: 1.8;
	font-size: 1.25em;
	background: #fff;
	padding: 20px;
	border-radius: 4px;
	box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
	min-height: 100px;
	overflow-wrap: break-word;
}

.lyrics-plain {
	white-space: pre-wrap;
	text-align: left;
}

.lyrics-plain p {
	margin-bottom: 0.6em;
	text-align: left;
	min-height: 1.2em;
}

.lyrics-plain p:empty::before {
	content: '\00a0';
	display: inline-block;
}


/* Chinese Lyrics Specific Styles */
.lyrics-chinese {
	text-align: left;
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 0.5em;
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	text-align: left;
	min-height: 2.5em;
}

.lyrics-chinese .lyrics-line:last-child {
	border-bottom: none;
	margin-bottom: 0;
}

.singer-tag {
	flex-shrink: 0;
	text-align: right;
	padding-right: 0.5em;
	margin-right: 0.5em;
	font-weight: bold;
	color: #888;
	font-size: 0.75em;
	white-space: nowrap;
	line-height: 1.4;
	padding-top: 0.45em;
	align-self: flex-start;
	max-width: 120px;
	overflow: hidden;
	text-overflow: ellipsis;
}


.char-pinyin-pair {
	display: inline-flex;
	flex-direction: column;
	align-items: center;
	margin: 0 0.2em 0.6em 0;
	min-width: 1.3em;
	text-align: center;
	vertical-align: top;
	position: relative;
	padding-top: 1.1em;
}

.pinyin {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	text-align: center;
	font-size: 0.6em;
	color: #555;
	height: 1.1em;
	line-height: 1;
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: clip;
	font-family: inherit;
	min-width: 1px;
}

.pinyin:empty::before {
	content: '\00a0';
}


.char {
	font-size: 1em;
	line-height: 1.2;
	display: block;
	color: #111;
	min-width: 1px;
	font-family: 'Noto Sans SC', 'Microsoft YaHei', sans-serif;
}

.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before {
	content: '\00a0';
}


/* Style for instrumental/no lyrics messages */
.lyrics-display>div>p>i {
	display: block;
	text-align: center;
	font-size: 1.1em;
	color: #666;
	margin-top: 25px;
}
</style>