<template>
	<div class="karaoke-app">
		<h1>Chinese Karaoke Helper</h1>

		<!-- API Key Input -->
		<div class="api-key-section">
			<label for="gemini-key">Gemini API Key:</label>
			<input id="gemini-key" type="password" v-model="geminiApiKey" placeholder="Enter your Gemini API Key" />
			<p class="api-key-notice">
				Your API key is stored locally in your browser's localStorage and is
				never sent anywhere except directly to Google's API.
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
			<button @click="goBackToSearch" class="back-button">← Back to Search Results</button>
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
				<li v-for="(item, index) in searchHistory" :key="`history-${index}`">
					<button @click="selectFromHistory(item)"
						:disabled="isLoadingLyrics || isLoadingConversion || isLoadingSearch">
						{{ item.trackName }} - {{ item.artistName }}
					</button>
				</li>
			</ul>
			<button @click="clearHistory" v-if="searchHistory.length > 0" class="clear-history-button">Clear History</button>
		</div>

	</div>
</template>

<script setup>
import { ref, onMounted, watch, nextTick } from 'vue';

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
const GEMINI_API_URL_STREAMING = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:streamGenerateContent'; // Updated to recommended flash model
const CHINESE_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const MAX_HISTORY = 50;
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
	// Robust check for expected structure
	if (!lineData || typeof lineData !== 'object' || !Array.isArray(lineData.chars) || !Array.isArray(lineData.pinyins) || typeof lineData.singerTag === 'undefined') {
		console.warn(`Invalid line structure received from API:`, lineData, `Original line approx: "${originalLineText}"`);
		// Return a fallback structure representing the original text unprocessed
		return { items: [], singerTag: null, originalText: `[Invalid API Data] ${originalLineText}` };
	}

	console.log(lineData)

	const singerTag = lineData.singerTag === "" || lineData.singerTag === undefined ? null : lineData.singerTag;

	// Ensure arrays have matching lengths, padding if necessary (shouldn't happen with schema enforcement)
	const maxLength = Math.max(lineData.chars.length, lineData.pinyins.length);
	if (lineData.chars.length !== lineData.pinyins.length) {
		console.warn(`Mismatched lengths. Chars: ${lineData.chars.length}, Pinyins: ${lineData.pinyins.length}. Padding/truncating. Orig: "${originalLineText}"`, lineData);
	}

	const items = [];
	for (let i = 0; i < maxLength; i++) {
		const char = (i < lineData.chars.length && typeof lineData.chars[i] === 'string') ? lineData.chars[i] : '?';
		// Ensure pinyin is string or null
		const pinyin = (i < lineData.pinyins.length && (typeof lineData.pinyins[i] === 'string' || lineData.pinyins[i] === null)) ? lineData.pinyins[i] : null;
		items.push({ char, pinyin });
	}

	// Also store the original text from the input chunk for potential fallback rendering or debugging
	// Note: This 'originalText' is the text *after* potentially stripping a tag, matching 'chars'
	const reconstructedOriginal = lineData.chars.join('');

	// Handle genuinely empty lines (after tag removal)
	if (!singerTag && items.length === 0 && reconstructedOriginal.trim() === "") {
		// Return structure that renders as empty line in template
		return { items: [], singerTag: null, originalText: "" };
	}

	// Return the structured line, including the reconstructed original lyric part
	return { items, singerTag, originalText: reconstructedOriginal };
}


// --- MODIFIED: Stream Processing Function (Processes ONE chunk) ---
async function streamProcessLyricsChunk(lyricsChunkText, apiKey, schema, onLinesReceived, onError, onComplete) {
	if (!lyricsChunkText || !lyricsChunkText.trim()) {
		console.log("Skipping empty lyrics chunk for streaming.");
		onComplete(); // Signal completion immediately for this empty chunk
		return;
	}
	// console.log("Starting streamProcessLyricsChunk for text:", lyricsChunkText.substring(0, 100) + "..."); // Log start

	let accumulatedJsonText = '';
	let lastProcessedLineIndex = -1; // Track the index within this *chunk*
	let fullResponseReceived = false;
	let finalError = null; // Store error to report at the end
	let processedLineCount = 0; // Count lines yielded via callback for this chunk

	// Use the refined prompt - applied to the chunk
	const prompt = `
    Analyze the following chunk of song lyrics line by line. Your output MUST be ONLY the JSON object matching the schema.
    For each line in this chunk:
    1. Identify Tag: Check if the line starts EXACTLY with a tag enclosed in square brackets (e.g., '[MALE]:', '[DUET]', '[背景]'). It might include a colon.
    2. Extract Tag: If a starting tag is found, extract it fully (including brackets and any trailing colon) into 'singerTag'. The rest of the line is the lyric content.
    3. No Tag: If no starting tag is found, set 'singerTag' to null. The entire line is the lyric content.
    4. Process Lyric Content:
       a. Create 'chars' array: For each character in the lyric content:
          - If it's a Chinese character, rewrite it as Simplified Chinese.
          - If it's a non-Chinese character (like English letter, punctuation, number, symbol, emoji), keep it as is. Preserve original case for non-Chinese.
          - Each element MUST be a single character string. Handle multi-byte characters correctly.
       b. Create 'pinyins' array: Create a parallel array to 'chars'. For each corresponding character in the 'chars' array:
          - If it's a Chinese character, provide its Hanyu Pinyin with tone marks (e.g., "mā", "mǎ", "ma").
          - If it's a non-Chinese character (letter, number, punctuation, symbol, emoji), use null.
          - This array MUST have the exact same length as the 'chars' array.
    5. Line Structure: Maintain the original line structure FROM THE INPUT CHUNK. Each input line corresponds to one object in the output 'lines' array. An empty input line should result in an object with singerTag: null, chars: [], pinyins: []. Preserve whitespace characters within lines if they are part of the lyrics (excluding leading/trailing whitespace unless meaningful).
    6. Strict JSON Output: Respond ONLY with the JSON object conforming to the provided schema. Do not include explanations, markdown formatting (like \`\`\`json), or any text outside the JSON structure. Ensure the final output is a single, valid JSON object containing the 'lines' array for this chunk.

    Schema: ${JSON.stringify(schema)}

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
				// response_schema: schema, // Keep schema in prompt, not strict config for more flexibility if needed
			},
			safetySettings: [ // Example: Relax safety slightly if needed, adjust carefully
				{ category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
				{ category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
				{ category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
				{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
			]
		};
		const requestUrl = `${GEMINI_API_URL_STREAMING}?key=${apiKey}&alt=sse`;

		const response = await fetch(requestUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', },
			body: JSON.stringify(requestBody),
		});

		// Basic fetch error handling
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
			if (response.status === 403) { // Permissions
				throw new Error(`Permission denied. Ensure the Gemini API is enabled for your key and project. Server message: ${errorMessage}`);
			}
			if (response.status === 429) { // Rate limiting
				throw new Error(`Rate limit exceeded. Please wait and try again. Server message: ${errorMessage}`);
			}
			// Catch potential schema/prompt errors signaled by 400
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

		// console.log("Starting stream reading loop for chunk...");
		while (!done) {
			const { value, done: streamDone } = await reader.read();
			done = streamDone;

			if (value) {
				currentBuffer += value;
				let lines = currentBuffer.split('\n');
				let processedSSELinesCount = 0; // How many SSE 'data:' lines processed in this loop iteration

				for (let i = 0; i < lines.length - 1; i++) { // Process all complete lines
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

								// --- Attempt to parse and extract new lines from accumulated text ---
								try {
									let potentialJsonString = accumulatedJsonText.trim();
									// Basic cleanup attempts
									if (potentialJsonString.startsWith('```json')) {
										potentialJsonString = potentialJsonString.substring(7).trimStart();
									}
									if (potentialJsonString.endsWith('```')) {
										potentialJsonString = potentialJsonString.substring(0, potentialJsonString.length - 3).trimEnd();
									}

									// Look for the lines array structure
									const linesMatch = potentialJsonString.match(/"lines"\s*:\s*(\[.*)/s);

									if (linesMatch && linesMatch[1]) {
										let linesArrayString = linesMatch[1];
										let currentParsedObjects = [];

										// Strategy: Parse complete objects within the potentially incomplete array string
										// Find potential complete objects: { ... }
										const objectRegex = /\{(?![^{}]*\{)[^{}]*?\}/g; // Matches {} pairs, avoiding nesting issues mostly
										let match;
										let parseableSegment = '['; // Start building a valid JSON array string
										let objectsFoundCount = 0;
										let lastIndex = 0;


										while ((match = objectRegex.exec(linesArrayString)) !== null) {
											// Ensure we're matching sequentially from the start of the array content
											if (match.index >= lastIndex) {
												try {
													// Validate the parsed object structure slightly before adding
													const tempParsed = JSON.parse(match[0]);
													if (tempParsed && typeof tempParsed === 'object' && tempParsed.chars && tempParsed.pinyins) {
														if (objectsFoundCount > 0) {
															parseableSegment += ',';
														}
														parseableSegment += match[0];
														objectsFoundCount++;
														lastIndex = match.index + match[0].length;
													} else {
														// console.warn("Skipping invalid object structure found by regex:", match[0]);
														break; // Stop if structure looks wrong
													}

												} catch (objParseError) {
													// console.warn("Failed to parse individual object via regex, likely mid-stream:", match[0], objParseError.message);
													break; // Stop processing objects if one fails
												}
											}
										}
										parseableSegment += ']'; // Close the array string

										if (objectsFoundCount > 0) {
											try {
												currentParsedObjects = JSON.parse(parseableSegment);
											} catch (segmentParseError) {
												// console.warn("Could not parse reconstructed segment:", parseableSegment, segmentParseError.message);
												// Fallback: leave currentParsedObjects empty or handle error
												currentParsedObjects = [];
											}
										}


										if (Array.isArray(currentParsedObjects) && currentParsedObjects.length > lastProcessedLineIndex + 1) {
											const newRawLines = currentParsedObjects.slice(lastProcessedLineIndex + 1);
											// console.log(`Parsed ${newRawLines.length} new lines from chunk. Total Accum in chunk: ${currentParsedObjects.length}`); // Debug

											// Map original line text from the input chunk (best effort)
											const originalChunkLines = lyricsChunkText.split('\n');
											const transformedNewLines = newRawLines.map((rawLine, idx) => {
												const originalIndexInChunk = lastProcessedLineIndex + 1 + idx;
												const originalText = originalChunkLines[originalIndexInChunk] ?? `[Line ${originalIndexInChunk} not found]`;
												return transformRawLineData(rawLine, originalText);
											});

											if (transformedNewLines.length > 0) {
												onLinesReceived(transformedNewLines); // Pass to callback
												lastProcessedLineIndex += transformedNewLines.length; // Update counter for this chunk
												processedLineCount += transformedNewLines.length;
											}
										}
									}

								} catch (incrementalParseError) {
									// console.warn("Incremental parse/processing error (might be expected):", incrementalParseError.message);
								}
								// --- End incremental processing ---

							} else {
								// Check for errors/finish reasons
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
										console.error("!!! MAX_TOKENS hit during streaming for chunk. Result might be incomplete. !!!");
										finalError = new Error("Processing stopped on chunk: Maximum response length reached.");
									} else if (finishReason === 'SAFETY') {
										console.error("!!! SAFETY block hit during streaming for chunk. !!!");
										const blockedReason = safetyRatings?.find(r => r.blocked)?.category || promptFeedback?.blockReason || 'Unknown Safety Reason';
										finalError = new Error(`Processing stopped on chunk due to safety settings (${blockedReason}).`);
									} else {
										finalError = new Error(`Processing chunk stopped unexpectedly: ${finishReason}`);
									}
								}
								if (finishReason === 'STOP') {
									fullResponseReceived = true; // Mark that we expect the full JSON now for this chunk
								}
							}
						} catch (parseError) {
							console.error(`Error parsing SSE data chunk:`, parseError, `Chunk: "${jsonDataChunk}"`);
							if (!finalError) finalError = new Error(`Error parsing streaming data: ${parseError.message}`);
						}
					}
				} // end for loop over SSE lines
				if (processedSSELinesCount > 0) {
					currentBuffer = lines[lines.length - 1]; // Keep incomplete line for next iteration
				}
			} // end if(value)

			if (done) {
				// console.log("Stream reading finished for chunk (done=true).");
				break;
			}
		} // end while(!done)

		// console.log("Stream loop for chunk finished. Processing final accumulated data.");
		// --- Final Processing after Stream Ends for the Chunk ---
		let finalParsedLines = [];
		if (accumulatedJsonText) {
			accumulatedJsonText = accumulatedJsonText.trim();
			if (accumulatedJsonText.startsWith('```json')) {
				accumulatedJsonText = accumulatedJsonText.substring(7).trimStart();
			}
			if (accumulatedJsonText.endsWith('```')) {
				accumulatedJsonText = accumulatedJsonText.substring(0, accumulatedJsonText.length - 3).trimEnd();
			}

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

		// Process any lines found in the final parse that weren't processed incrementally
		if (finalParsedLines.length > lastProcessedLineIndex + 1) {
			const newRawLines = finalParsedLines.slice(lastProcessedLineIndex + 1);
			// console.log(`Processing ${newRawLines.length} final lines from chunk.`); // Debug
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

		// Check if we received fewer lines than expected for this CHUNK
		const inputChunkLineCount = lyricsChunkText.split('\n').length;
		if (!finalError && (processedLineCount < inputChunkLineCount) && fullResponseReceived) {
			console.warn(`Processed ${processedLineCount} lines, but input chunk had ${inputChunkLineCount}. Potential truncation or parsing issue in chunk.`);
			// Do not set finalError for this, maybe it's just empty lines at end.
		}


	} catch (error) {
		console.error('!!! Error in streamProcessLyricsChunk Execution !!!:', error);
		finalError = error; // Store the caught error
	} finally {
		// console.log(`Stream processing for chunk finished. Processed ${processedLineCount} lines.`);
		if (finalError) {
			onError(finalError); // Report any fatal error for this chunk
		}
		onComplete(); // Signal completion (success or failure) for this chunk
	}
}


// --- MODIFIED: Main Conversion Function using Chunking & Streaming ---
async function convertChineseLyrics(plainLyrics) {
	// 1. Initial Checks
	if (!geminiApiKey.value) {
		errorMessage.value = "Please enter your Gemini API Key to process Chinese lyrics.";
		// Provide original text as fallback
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
		return;
	}

	if (plainLyrics && CHINESE_REGEX.test(plainLyrics)) {
		isLoadingConversion.value = true;
		errorMessage.value = ''; // Clear previous errors
		conversionProgress.value = '(Preparing...)';

		// --- Initialize state for the entire conversion process ---
		processedLyrics.value = { isChinese: true, lines: [] };
		let totalLinesProcessed = 0;
		const linesArray = plainLyrics.split('\n');
		const totalInputLines = linesArray.length;
		const numChunks = Math.ceil(totalInputLines / API_INPUT_CHUNK_SIZE);
		let overallError = null; // Track if any chunk fails

		try {
			// --- Loop through chunks ---
			for (let chunkIndex = 0; chunkIndex < numChunks; chunkIndex++) {
				if (overallError) break; // Stop if a previous chunk failed

				const startIndex = chunkIndex * API_INPUT_CHUNK_SIZE;
				const endIndex = startIndex + API_INPUT_CHUNK_SIZE;
				const currentChunkLines = linesArray.slice(startIndex, endIndex);
				const chunkText = currentChunkLines.join('\n');

				if (!chunkText.trim()) {
					// console.log(`Skipping empty chunk ${chunkIndex + 1}/${numChunks}`);
					continue; // Skip API call for empty chunk
				}

				conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;

				// --- Create a Promise to wrap the streaming call for this chunk ---
				// This makes the loop `await` the completion of the chunk's stream
				await new Promise((resolve, reject) => {
					const handleNewLines = (newLines) => {
						if (processedLyrics.value?.lines) {
							// Use concat for reactivity
							processedLyrics.value.lines = processedLyrics.value.lines.concat(newLines);
							totalLinesProcessed += newLines.length;
							conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
							// Add a slight delay and check if still loading to prevent race condition on final update
							setTimeout(() => {
								if (isLoadingConversion.value) {
									conversionProgress.value = `(Chunk ${chunkIndex + 1}/${numChunks}, Line ${totalLinesProcessed}/${totalInputLines}...)`;
								}
							}, 50); // Small delay
						} else {
							console.error("processedLyrics state is invalid when receiving lines.");
						}
					};

					const handleStreamError = (error) => {
						console.error(`Error during conversion (Chunk ${chunkIndex + 1}):`, error);
						errorMessage.value = `Error during conversion: ${error.message}. Partial results may be shown.`;
						overallError = error; // Set the overall error flag
						conversionProgress.value = `(Error in Chunk ${chunkIndex + 1})`;
						reject(error); // Reject the promise for this chunk
					};

					const handleStreamComplete = () => {
						// console.log(`Chunk ${chunkIndex + 1} processing complete.`);
						resolve(); // Resolve the promise when the chunk's stream is done
					};

					// --- Call the streaming function for the current chunk ---
					streamProcessLyricsChunk(
						chunkText,
						geminiApiKey.value,
						GEMINI_LYRICS_SCHEMA,
						handleNewLines,
						handleStreamError,
						handleStreamComplete
					).catch(setupError => {
						// Catch synchronous errors setting up the stream for this chunk
						handleStreamError(new Error(`Setup error for chunk ${chunkIndex + 1}: ${setupError.message}`));
					});
				}); // End of Promise wrapping streamProcessLyricsChunk

			} // End of chunk loop

		} catch (error) {
			// This catch block now primarily catches errors from the Promise rejection (i.e., stream errors)
			// or potential synchronous errors outside the promise/stream call itself.
			console.error('!!! Overall error during chunked conversion !!!:', error);
			if (!errorMessage.value) { // Don't overwrite specific stream error
				errorMessage.value = `An unexpected error occurred during conversion: ${error.message}`;
			}
			overallError = error; // Ensure error state is captured
		} finally {
			// This runs after the loop finishes or breaks due to error
			isLoadingConversion.value = false; // Turn off loading indicator
			if (overallError) {
				// Error message and progress already set by handleStreamError
				conversionProgress.value = `(Finished with error)`;
			} else {
				conversionProgress.value = `(Complete - ${totalLinesProcessed} lines processed)`;
			}
			// Optionally clear progress message after a delay
			setTimeout(() => { if (!isLoadingConversion.value) conversionProgress.value = ''; }, 4000);

			// Fallback display if conversion failed completely AND left lyrics empty
			if (overallError && (!processedLyrics.value || !processedLyrics.value.lines || processedLyrics.value.lines.length === 0)) {
				console.warn("Conversion failed, falling back to plain text display.");
				processedLyrics.value = {
					isChinese: false, // Mark as plain
					lines: plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line }))
				};
			}

		}

	} else {
		// Handle non-Chinese lyrics (or empty lyrics)
		// console.log("Lyrics are not Chinese or are empty. Displaying as plain text.");
		processedLyrics.value = {
			isChinese: false,
			lines: plainLyrics ? plainLyrics.split('\n').map(line => ({ items: [], singerTag: null, originalText: line })) : []
		};
		isLoadingConversion.value = false; // Ensure loading is off
		conversionProgress.value = ''; // Clear progress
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
				// This function now manages isLoadingConversion internally across chunks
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

function goBackToSearch() {
	// ... (keep existing goBackToSearch function)
	selectedSong.value = null;
	processedLyrics.value = null;
	errorMessage.value = '';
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
		// Use structuredClone for deep copying complex objects
		processedLyrics.value = historyItem.processedLyricsData
			? structuredClone(historyItem.processedLyricsData)
			: null;
	} catch (e) {
		console.warn("structuredClone failed for history, using JSON fallback.", e);
		try {
			// Fallback to JSON stringify/parse if structuredClone is not supported or fails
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

// Modified addToHistory - simplified, watcher handles lyric updates
function addToHistory(songData, isInstrumental) {
	if (!songData || songData.id === undefined || songData.id === null) {
		console.warn("Attempted to add invalid song stub to history:", songData);
		return;
	}

	const existingIndex = searchHistory.value.findIndex(item => item.id === songData.id);

	let entryData;
	if (existingIndex > -1) {
		// Move existing to top
		entryData = searchHistory.value.splice(existingIndex, 1)[0];
		// Update instrumental status if needed
		entryData.isInstrumental = isInstrumental;
		// Clear potentially stale lyrics; watcher will add fresh ones if conversion succeeds
		entryData.processedLyricsData = null;
	} else {
		// Create new entry stub
		entryData = {
			id: songData.id,
			trackName: songData.trackName,
			artistName: songData.artistName,
			albumName: songData.albumName,
			duration: songData.duration,
			processedLyricsData: null, // Will be filled by watcher
			isInstrumental: isInstrumental
		};
	}

	searchHistory.value.unshift(entryData); // Add/move to the beginning

	// Enforce history limit
	if (searchHistory.value.length > MAX_HISTORY) {
		searchHistory.value.pop(); // Remove the oldest entry
	}
	// localStorage saving handled by watcher
}


// --- Lifecycle & Persistence ---
onMounted(() => {
	// ... (keep existing onMounted)
	const storedKey = localStorage.getItem('geminiApiKey');
	if (storedKey) {
		geminiApiKey.value = storedKey;
	}
	const storedHistory = localStorage.getItem('karaokeSearchHistory');
	if (storedHistory) {
		try {
			const parsedHistory = JSON.parse(storedHistory);
			if (Array.isArray(parsedHistory)) {
				// Validate each history item more carefully on load
				searchHistory.value = parsedHistory.filter(item =>
					item && typeof item.id === 'number' && // Assuming LRCLIB IDs are numbers
					typeof item.trackName === 'string' && item.trackName &&
					typeof item.artistName === 'string' && item.artistName &&
					(item.albumName === null || typeof item.albumName === 'string') &&
					typeof item.duration === 'number' && item.duration >= 0 &&
					typeof item.isInstrumental === 'boolean' &&
					// Allow null or valid object for processedLyricsData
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
	localStorage.setItem('geminiApiKey', newKey);
});

// Watcher to save history to localStorage
watch(searchHistory, (newHistory) => {
	try {
		localStorage.setItem('karaokeSearchHistory', JSON.stringify(newHistory));
	} catch (e) {
		console.error("Failed to save search history to localStorage:", e);
		// Avoid flooding user with errors, maybe just log it.
		// errorMessage.value = "Could not save search history (storage might be full).";
	}
}, { deep: true }); // Deep watch is crucial here

// --- Watcher: Update History Entry When Conversion Finishes ---
watch([isLoadingConversion, errorMessage], ([loading, errorMsg], [prevLoading, prevErrorMsg]) => {
	// Trigger condition: Conversion just finished (loading went from true to false)
	// AND there's a selected song that is NOT instrumental
	if (prevLoading && !loading && selectedSong.value && !selectedSong.value.instrumental) {
		// console.log("Conversion finished watcher triggered for song:", selectedSong.value.trackName);
		const historyIndex = searchHistory.value.findIndex(item => item.id === selectedSong.value.id);
		if (historyIndex > -1) {
			let lyricsToStore = null;
			let success = false;

			// Only store lyrics if conversion didn't end with a persistent error message
			// AND lyrics actually exist and have content
			if (processedLyrics.value && processedLyrics.value.lines && processedLyrics.value.lines.length > 0) {
				// Check if the current error message indicates a conversion failure
				const isConversionError = errorMsg && (errorMsg.toLowerCase().includes("error during conversion") || errorMsg.toLowerCase().includes("gemini api error") || errorMsg.toLowerCase().includes("failed to parse") || errorMsg.toLowerCase().includes("blocked"));

				if (!isConversionError) {
					try {
						// Deep clone the final state for history using structuredClone
						lyricsToStore = structuredClone(processedLyrics.value);
						success = true;
						// console.log("Updating history entry with final processed lyrics (structuredClone).");
					} catch (cloneError) {
						console.warn("structuredClone failed for history update, trying JSON fallback.", cloneError);
						try {
							lyricsToStore = JSON.parse(JSON.stringify(processedLyrics.value));
							success = true;
							// console.log("Updating history entry with final processed lyrics (JSON fallback).");
						} catch (jsonError) {
							console.error("Failed to clone final lyrics for history via JSON:", jsonError);
							// Store null if cloning fails completely
						}
					}
				} else {
					// console.log("Skipping history lyrics update due to conversion error message present:", errorMsg);
				}
			} else {
				// console.log("Skipping history lyrics update as final lyrics are empty/null.");
			}

			// Update the specific entry in the history array
			// Create a new object copy to potentially help with reactivity if direct modification isn't picked up
			const updatedEntry = {
				...searchHistory.value[historyIndex],
				processedLyricsData: lyricsToStore,
				isInstrumental: false // Reaffirm it's not instrumental
			};
			// Replace the item in the array. This triggers the deep watcher for localStorage saving.
			searchHistory.value.splice(historyIndex, 1, updatedEntry);
			// console.log(`History updated for ${selectedSong.value.trackName}. Lyrics stored: ${success}`);

		} else {
			console.warn("Attempted to update history on conversion end, but song not found in history array:", selectedSong.value?.trackName);
			// This shouldn't happen if addToHistory was called correctly in selectSong
		}
	}
});

</script>

<style>
/* Styles remain exactly the same as before */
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
	/* Spacing */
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
	/* Allow error messages to wrap */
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

.search-results li,
.search-history li {
	margin-bottom: 8px;
}

.search-results button,
.search-history button:not(.clear-history-button) {
	/* Style history item buttons like results */
	background: none;
	border: none;
	color: #007bff;
	text-decoration: underline;
	cursor: pointer;
	padding: 5px;
	text-align: left;
	font-size: 1em;
	display: block;
	/* Make buttons take full width */
	width: 100%;
	border-radius: 3px;
}

.search-results button:hover:not(:disabled),
.search-history button:not(.clear-history-button):hover:not(:disabled) {
	color: #0056b3;
	background-color: #e9ecef;
	/* Subtle hover */
}

.search-results button:disabled,
.search-history button:disabled {
	color: #999;
	text-decoration: none;
	cursor: not-allowed;
	background-color: transparent;
	/* No hover effect when disabled */
}


.clear-history-button {
	/* Specific style for Clear History */
	background: none;
	border: none;
	color: #dc3545;
	/* Red color */
	text-decoration: underline;
	cursor: pointer;
	padding: 8px 5px;
	text-align: left;
	font-size: 0.9em;
	margin-top: 15px;
	/* Space above clear button */
	display: inline-block;
	/* Don't take full width */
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
	/* For back button positioning */
}

.lyrics-display h2,
.lyrics-display h3,
.lyrics-display p {
	text-align: left;
	/* Align song info left */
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
	/* Space before lyrics content */
}

.back-button {
	display: inline-block;
	margin-bottom: 15px;
	background: #eee;
	border: 1px solid #ccc;
	padding: 6px 12px;
	border-radius: 4px;
	cursor: pointer;
	font-size: 0.9em;
	color: #333;
}

.back-button:hover {
	background: #ddd;
	border-color: #bbb;
}


.lyrics-content {
	margin-top: 15px;
	line-height: 1.8;
	font-size: 1.25em;
	/* Slightly larger lyrics */
	background: #fff;
	padding: 20px;
	/* More padding */
	border-radius: 4px;
	box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
	min-height: 100px;
	/* Give it some minimum height while loading */
	overflow-wrap: break-word;
	/* Prevent long lines from overflowing */
}

.lyrics-plain {
	white-space: pre-wrap;
	/* Preserve whitespace and wrap */
	text-align: left;
	/* Align plain text left by default */
}

.lyrics-plain p {
	margin-bottom: 0.6em;
	text-align: left;
	/* Ensure paragraphs are left-aligned */
	min-height: 1.2em;
	/* Ensure empty lines take up space */
}

/* Render non-breaking space for truly empty <p> tags */
.lyrics-plain p:empty::before {
	content: '\00a0';
	/* Non-breaking space */
	display: inline-block;
}


/* Chinese Lyrics Specific Styles */
.lyrics-chinese {
	text-align: left;
	/* Ensure the block of lines is left-aligned */
}

.lyrics-chinese .lyrics-line {
	margin-bottom: 0.5em;
	/* Space between lines */
	display: flex;
	/* Use flexbox for layout */
	flex-wrap: wrap;
	/* Allow characters to wrap to the next line */
	align-items: flex-start;
	/* Align tag and chars to the top */
	text-align: left;
	/* Default text alignment within the line */
	padding-bottom: 0.5em;
	/* Space for border */
	min-height: 2.5em;
	/* Ensure empty lines still have height and border */
}

/* Remove border from last line */
.lyrics-chinese .lyrics-line:last-child {
	border-bottom: none;
	margin-bottom: 0;
	/* No extra margin below last line */
}

.singer-tag {
	flex-shrink: 0;
	/* Don't shrink the tag */
	text-align: right;
	/* Align text inside tag right */
	padding-right: 0.5em;
	/* Space between tag and first char */
	margin-right: 0.5em;
	/* Space after the tag element */
	font-weight: bold;
	color: #888;
	font-size: 0.75em;
	/* Smaller tag */
	white-space: nowrap;
	/* Prevent tag wrapping */
	line-height: 1.4;
	/* Adjust line height for vertical alignment */
	padding-top: 0.45em;
	/* Nudge down to align better with top of chars */
	align-self: flex-start;
	/* Keep tag at the top of the flex line */
	max-width: 120px;
	/* Limit tag width */
	overflow: hidden;
	text-overflow: ellipsis;
}


.char-pinyin-pair {
	display: inline-flex;
	/* Changed from inline-block */
	flex-direction: column;
	align-items: center;
	/* Center pinyin over char */
	margin: 0 0.2em 0.6em 0;
	/* Adjust spacing slightly */
	min-width: 1.3em;
	/* Ensure some width */
	text-align: center;
	vertical-align: top;
	/* Align pairs at the top */
	position: relative;
	/* For absolute positioning of pinyin */
	padding-top: 1.1em;
	/* Create space for pinyin */
}

.pinyin {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	text-align: center;
	font-size: 0.6em;
	/* Pinyin smaller */
	color: #555;
	height: 1.1em;
	/* Height of the pinyin space */
	line-height: 1;
	/* Tight line height */
	display: block;
	white-space: nowrap;
	/* Prevent pinyin wrapping */
	overflow: hidden;
	/* Hide overflow */
	text-overflow: clip;
	/* Clip overflow */
	font-family: inherit;
	/* Use app font */
	/* Ensure non-breaking space renders */
	min-width: 1px;
}

.pinyin:empty::before {
	content: '\00a0';
	/* Non-breaking space */
}


.char {
	font-size: 1em;
	/* Base character size */
	line-height: 1.2;
	/* Line height for the character */
	display: block;
	color: #111;
	/* Darker character color */
	min-width: 1px;
	/* Needed for empty space */
	font-family: 'Noto Sans SC', 'Microsoft YaHei', sans-serif;
	/* Explicitly suggest CJK fonts */
}

/* Ensure empty placeholders render with space */
.lyrics-chinese .lyrics-line .char-pinyin-pair .char:empty::before {
	content: '\00a0';
	/* Non-breaking space */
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