# Offline File Transfer Architecture

A comprehensive guide to the offline file transfer system that shares files using animated QR codes without requiring network connectivity.

## Table of Contents
1. [Introduction & Overview](#introduction--overview)
2. [System Architecture](#system-architecture)
3. [Transfer Flow - Sender Side](#transfer-flow---sender-side)
4. [Transfer Flow - Receiver Side](#transfer-flow---receiver-side)
5. [Fountain Code Technical Details](#fountain-code-technical-details)
6. [Binary Data Format](#binary-data-format)
7. [Part-Based Mode](#part-based-mode)
8. [Feedback Mechanism](#feedback-mechanism)
9. [Performance Characteristics](#performance-characteristics)
10. [Configuration Options](#configuration-options)

---

## Introduction & Overview

### What is Offline File Transfer?

Offline file transfer shares files between devices using only cameras and displays - no network connection required. The sender displays animated QR codes containing encoded file data, while the receiver scans these codes to reconstruct the original file.

The QR codes are not encrypted: anyone who can see or record the sender's screen can read the file.

### Why It Exists

- **Air-gapped transfer**: Move files between isolated systems
- **Network-free operation**: Works in environments without WiFi or cellular connectivity
- **No infrastructure required**: No servers, no cloud services, no accounts
- **Visual verification**: Users can physically see and control the data transfer

### High-Level System Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        OFFLINE FILE TRANSFER SYSTEM                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   SENDER DEVICE                              RECEIVER DEVICE                 │
│   ┌──────────────┐                          ┌──────────────┐                │
│   │              │                          │              │                │
│   │  File Data   │                          │   Camera     │                │
│   │      ↓       │                          │      ↓       │                │
│   │  Fountain    │     QR Code Stream       │   QR Code    │                │
│   │  Encoder     │  ═══════════════════►    │   Scanner    │                │
│   │      ↓       │      (Display→Camera)    │      ↓       │                │
│   │  Animated    │                          │   Fountain   │                │
│   │  QR Display  │                          │   Decoder    │                │
│   │              │                          │      ↓       │                │
│   │              │      Feedback QR         │  Rebuilt     │                │
│   │   Camera     │  ◄═══════════════════    │  File        │                │
│   │  (optional)  │      (optional)          │              │                │
│   └──────────────┘                          └──────────────┘                │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Key Benefits

| Benefit | Description |
|---------|-------------|
| **Offline Operation** | Zero network dependency - works anywhere |
| **Any-Order Reception** | Chunks can be received in any sequence |
| **Rateless Encoding** | Unlimited chunks from finite data |
| **Self-Healing** | Missing chunks are automatically compensated |
| **Part-Based Transfer** | Each part is decoded and verified on its own |

---

## System Architecture

### Component Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          SYSTEM COMPONENTS                                   │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐         │
│  │   React UI      │    │   Web Workers   │    │   WASM Module   │         │
│  │   Components    │◄──►│   (Background)  │◄──►│   (Rust Core)   │         │
│  │                 │    │                 │    │                 │         │
│  │  • QR Display   │    │  • QR images    │    │  • Fountain     │         │
│  │  • Scanner      │    │                 │    │    Encoder      │         │
│  │  • Progress     │    │  • Decoder      │    │  • Fountain     │         │
│  │  • Controls     │    │    Worker       │    │    Decoder      │         │
│  └─────────────────┘    └─────────────────┘    │  • Distribution │         │
│                                                │  • Checksum     │         │
│                                                └─────────────────┘         │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Module Responsibilities

| Module | Responsibility |
|--------|----------------|
| **React UI** | User interaction, QR display, camera capture, progress visualization |
| **Web Workers** | Render the sender's QR images, read camera frames and run the decoder, to keep the UI responsive. The encoder runs on the page's own thread |
| **WASM Encoder** | Splits file into blocks, generates fountain-encoded chunks |
| **WASM Decoder** | Processes received chunks, runs belief propagation, reconstructs data |
| **Distribution** | Robust Soliton degree sampling for optimal chunk generation |
| **Checksum** | CRC32 validation at chunk, part, and file levels |

### Data Flow Through the System

```
SENDER FLOW:
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  User    │    │  React   │    │  WASM    │    │  Worker  │    │  Screen  │
│  selects │───►│  reads   │───►│  encodes │───►│  renders │───►│  shows   │
│  file    │    │  file    │    │  chunks  │    │  QR code │    │  stream  │
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘

RECEIVER FLOW:
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  Camera  │    │  React   │    │  Worker  │    │  WASM    │    │  File    │
│  scans   │───►│  parses  │───►│  adds to │───►│  decodes │───►│  rebuilt │
│  QR      │    │  QR data │    │  decoder │    │  blocks  │    │  & saved │
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
```

---

## Transfer Flow - Sender Side

### Step-by-Step Sender Workflow

```mermaid
flowchart TD
    A[1. File Selection] --> B[2. Mode Configuration]
    B --> C{Mode the user picks}
    C -->|One-Way| D[Single Mode]
    C -->|Interactive| E[Part-Based Mode]
    D --> F[3. Metadata QR Generation]
    E --> F
    F --> G[4. Fountain Encoding<br/>WASM]
    G --> H[5. Animated QR Stream Display]
    H --> I{Receiver has<br/>the whole file?}
    I -->|Yes| M[8. Transfer Complete]
    I -->|No, Interactive:<br/>part complete| J[6. Feedback Reception<br/>Camera or typed code]
    I -->|No| H
    J --> L[7. ACK Display<br/>and next part]
    L --> H

    style A fill:#e1f5fe
    style M fill:#c8e6c9
    style H fill:#fff3e0
    style J fill:#fce4ec
```

### Detailed Step Descriptions

#### Step 1: File Selection
- User selects a file through the file picker
- File metadata extracted (name, size, type)
- Files over 5 MB are refused

#### Step 2: Mode Configuration
- The user picks the mode:
  - **Interactive** (up to 5 MB): part-based mode, the file split into parts
  - **One-Way** (up to 2 MB): single mode, the entire file encoded as one unit
- Block size and QR capacity constraints applied

#### Step 3: Metadata QR Generation
- First QR code contains transfer metadata:
  - Session ID, which ties feedback and ACK codes to this transfer
  - File name and total size
  - Block size and total block count
  - Part configuration (if applicable)
  - Whole-file checksum
- Receiver must scan this before data chunks

#### Step 4: Fountain Encoding
- File data split into fixed-size blocks
- WASM encoder initialized with blocks and configuration
- Seed offset taken from the timestamp, so sessions differ
- Encoder ready to generate unlimited chunks

#### Step 5: Animated QR Stream Display
- Chunks generated continuously from encoder
- Each chunk rendered as QR code
- Display shows a new chunk at the chosen rate (25 FPS by default, adjustable from 1 to 60)
- Stream continues indefinitely (rateless property)

#### Step 6: Feedback Reception (Interactive Mode)
- When a part other than the last is complete, the receiver shows a feedback QR and a short confirmation code
- Sender scans the QR, or types in the code when it has no camera
- Sender advances to the next part

#### Step 7: ACK Display
- Sender answers each feedback with an ACK QR
- Receiver scans the ACK and moves to the next part too

#### Step 8: Transfer Complete
- The receiver has every block and the file's checksum matches
- Nothing is sent back for the last part: the user stops the sender's stream

---

## Transfer Flow - Receiver Side

### Step-by-Step Receiver Workflow

```mermaid
flowchart TD
    A[1. Metadata QR Scanning] --> B[2. Decoder Initialization<br/>Web Worker]
    B --> C[3. Continuous Data QR Scanning]
    C --> D[4. Chunk Processing<br/>Parse binary, validate CRC]
    D --> E[5. Belief Propagation<br/>Decoder processes chunks]
    E --> F[6. Progress Tracking<br/>UI shows decoded %]
    F --> G{All Blocks<br/>Decoded?}
    G -->|No| H{Feedback<br/>Enabled?}
    H -->|Yes| I[7. Feedback Generation]
    H -->|No| C
    I --> C
    G -->|Yes| J[8. File Reconstruction]
    J --> K[9. Checksum Verification]
    K --> L{Checksum<br/>Valid?}
    L -->|Yes| M[10. Download Trigger]
    L -->|No| N[Transfer Corrupted]

    style A fill:#e1f5fe
    style M fill:#c8e6c9
    style N fill:#ffcdd2
    style C fill:#fff3e0
    style I fill:#fce4ec
```

### Detailed Step Descriptions

#### Step 1: Metadata QR Scanning
- Receiver starts camera and waits for metadata QR
- Metadata JSON parsed to extract transfer parameters
- Session ID recorded, to match the ACK codes to this transfer

#### Step 2: Decoder Initialization
- Web Worker spawned for background processing
- WASM decoder instantiated with metadata parameters
- Data structures initialized for chunk tracking

#### Step 3: Continuous Data QR Scanning
- Camera continuously captures frames
- QR decoder extracts binary data from each frame
- Magic bytes checked to identify fountain chunks
- Chunks carry no session ID, so a chunk from another transfer is only caught by the checksums

#### Step 4: Chunk Processing
- Binary chunk parsed to extract:
  - Seed value
  - Degree and block indices
  - Part information (if applicable)
  - Chunk data payload
  - CRC32 checksum
- Checksum validated; corrupted chunks discarded

#### Step 5: Belief Propagation
- Chunk added to decoder's processing queue
- If chunk references already-decoded blocks, XOR them out
- If chunk becomes degree-1 (singleton), decode that block
- Propagate newly decoded blocks to all pending chunks
- Cascade continues until no more singletons exist

#### Step 6: Progress Tracking
- UI displays: decoded blocks / total blocks
- Part progress shown for part-based transfers
- Scanning rate and decode efficiency metrics

#### Step 7: Feedback Generation (Interactive Mode)
- When a part other than the last completes:
  - Verify part checksum matches expected value
  - Generate feedback QR with part completion status
- Display feedback QR for sender to scan

#### Step 8: File Reconstruction
- When all blocks decoded, concatenate in order
- Trim padding from final block to exact file size

#### Step 9: Checksum Verification
- Compute CRC32 of reconstructed data
- Compare against checksum from metadata
- If mismatch, transfer marked as corrupted

#### Step 10: Download Trigger
- User clicks "Download file", which keeps the original filename
- File saved to user's downloads folder

---

## Fountain Code Technical Details

### What are LT (Luby Transform) Codes?

LT codes are **rateless erasure codes** - they can generate an unlimited number of encoded chunks from a finite source. Unlike traditional error correction codes with fixed redundancy, fountain codes let the receiver collect "enough" chunks from any subset. The required overhead varies with the degree distribution parameters (c, delta) and any doping/repair strategies employed.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    FOUNTAIN CODE CONCEPT                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Source Data: [Block 0] [Block 1] [Block 2] [Block 3]                      │
│                    │         │         │         │                          │
│                    ▼         ▼         ▼         ▼                          │
│              ┌─────────────────────────────────────────┐                    │
│              │          Fountain Encoder               │                    │
│              │    (infinite chunk generator)           │                    │
│              └─────────────────────────────────────────┘                    │
│                              │                                              │
│                              ▼                                              │
│   Encoded Chunks:  ○  ○  ○  ○  ○  ○  ○  ○  ○  ○  ...  ∞                    │
│                    ↓  ↓  ↓  ↓  ↓  ↓  ↓  ↓  ↓  ↓                            │
│                                                                              │
│   Receiver needs ANY ~110% of original size to decode (approximate;         │
│   actual overhead depends on Robust Soliton parameters c/delta and          │
│   doping rates - may be higher or lower in other configurations)            │
│   (e.g., 4 blocks → need ~4.4 chunks worth of data)                         │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Degree Distribution (Robust Soliton with Doping)

The degree of a chunk determines how many source blocks are XORed together. The degree distribution critically affects decode efficiency.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    DEGREE DISTRIBUTION                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Probability                                                                │
│        │                                                                     │
│   0.30 ┤  ██                                                                │
│        │  ██ ← Degree 1 (8% forced + natural)                               │
│   0.20 ┤  ██ ██                                                             │
│        │  ██ ██ ██ ← Degrees 2-3 (18% forced)                               │
│   0.10 ┤  ██ ██ ██ ██                                                       │
│        │  ██ ██ ██ ██ ██ ██ ██                                               │
│   0.05 ┤  ██ ██ ██ ██ ██ ██ ██ ██ ██ ██                                     │
│        │  ██ ██ ██ ██ ██ ██ ██ ██ ██ ██ ██ ██ ██                            │
│        └──1──2──3──4──5──6──7──8──9─10─11─12─13─...─► Degree                │
│                                                                              │
│   Doping Parameters:                                                         │
│   • degree1_rate = 8%  → Forces degree-1 for faster initial decoding        │
│   • low_degree_rate = 18% → Forces degree 2-3 for robust coverage           │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Robust Soliton Distribution** combines:
- **Ideal Soliton**: Mathematical optimum (but fragile in practice)
- **Robust component**: Adds "spike" near k/R for reliability
- **Doping**: Forces additional low-degree chunks for practical performance

### Encoding Process

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    ENCODING PROCESS                                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Step 1: Split into Blocks                                                 │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  File Data (3000 bytes)                                              │   │
│   │  ┌────────┬────────┬────────┐                                       │   │
│   │  │Block 0 │Block 1 │Block 2 │  (1000 bytes each)                    │   │
│   │  │ 1000B  │ 1000B  │ 1000B  │                                       │   │
│   │  └────────┴────────┴────────┘                                       │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   Step 2: Generate Chunk (seed → degree → indices → XOR)                    │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  Seed: 42                                                            │   │
│   │    ├─► Degree: 2 (from distribution)                                │   │
│   │    └─► Indices: [0, 2] (random selection)                           │   │
│   │                                                                      │   │
│   │  Chunk Data = Block[0] XOR Block[2]                                 │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   Step 3: Repeat with incrementing seeds → infinite stream                  │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Decoding Process (Belief Propagation / Peeling Algorithm)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    BELIEF PROPAGATION DECODING                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Initial State: No blocks decoded                                          │
│                                                                              │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  Chunk A: indices=[1]         → Degree 1! (Singleton)               │   │
│   │  Chunk B: indices=[0,1]       → Degree 2                            │   │
│   │  Chunk C: indices=[0,1,2]     → Degree 3                            │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   Step 1: Process Chunk A (singleton)                                       │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  Chunk A has degree 1 → Block[1] = Chunk A's data                   │   │
│   │  ✓ Block 1 decoded!                                                  │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   Step 2: Propagate Block 1 to other chunks                                 │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  Chunk B: indices=[0,1] → XOR out Block 1 → indices=[0]  (Singleton!)│  │
│   │  Chunk C: indices=[0,1,2] → XOR out Block 1 → indices=[0,2]         │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   Step 3: Process Chunk B (now singleton)                                   │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  Chunk B has degree 1 → Block[0] = Chunk B's reduced data           │   │
│   │  ✓ Block 0 decoded!                                                  │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   Step 4: Propagate Block 0                                                 │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │  Chunk C: indices=[0,2] → XOR out Block 0 → indices=[2]  (Singleton!)│  │
│   │  Block[2] = Chunk C's reduced data                                  │   │
│   │  ✓ Block 2 decoded!                                                  │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   ✓ All blocks decoded! Reconstruct original file.                          │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Decoding Strategy & Parameter Optimization

The system uses carefully tuned parameters to optimize for a specific decoding profile: **slow progress at the beginning, rapid completion at the end, with no "tail problem"** where you'd need to scan many additional chunks just to find the last few missing blocks.

#### The Deferred Decoding Strategy

Rather than attempting to decode after every chunk, the decoder waits strategically:

> Scope note: This deferred strategy applies to the **offline file transfer flow**.  
> The newer streamlined long-text fountain protocol uses **immediate per-frame decoding** (no 110% wait threshold), because payloads are expected to be small copy/paste text.

```mermaid
flowchart LR
    subgraph Phase1["Phase 1: Collection"]
        A[Receive chunks] --> B{Reached 110%?}
        B -->|No| A
    end

    subgraph Phase2["Phase 2: Rapid Decode"]
        B -->|Yes| C[First decode attempt]
        C --> D{Complete?}
        D -->|No| E[Receive more chunks]
        E --> F{5% more received?}
        F -->|Yes| G[Incremental decode]
        G --> D
        F -->|No| E
        D -->|Yes| H[Done!]
    end

    style A fill:#fff3e0
    style C fill:#e1f5fe
    style H fill:#c8e6c9
```

**Why wait until 110%?**

Attempting decoding too early is computationally wasteful. With only 80% of chunks received, belief propagation will stall quickly - most chunks have high degree and can't reduce to singletons without other blocks already decoded. The decoder would do significant work only to fail.

By waiting until ~110% of the theoretical minimum:
- High probability of immediate success (>95%)
- Single decode pass typically completes the entire file
- Avoids repeated expensive decode attempts that fail

**Decode Trigger Thresholds:**

| Phase | Threshold | Purpose |
|-------|-----------|---------|
| Early check | max(10, 2%) chunks | Repeated on each new chunk until a first block decodes, which proves the stream is decodable |
| First decode | 110% of total blocks | High-probability complete decode |
| Incremental | max(10, 5%) additional chunks | Finish remaining blocks if first attempt incomplete |

#### Avoiding the Tail Problem with Degree Doping

The "tail problem" in fountain codes occurs when most blocks are decoded but a few remain locked in high-degree chunks. Without degree-1 chunks covering those specific blocks, you might scan hundreds of additional chunks hoping to randomly hit the right ones.

**Solution: Forced Degree Doping**

The encoder artificially injects low-degree chunks:

| Parameter | Value | Effect |
|-----------|-------|--------|
| `degree1_rate` | 8% | Force 8% of chunks to be degree-1 (singletons) |
| `low_degree_rate` | 18% | Force 18% of chunks to be degree 2-3 |

```
Chunk Degree Distribution (with doping):

  Probability
       │
  0.30 ┤  ██
       │  ██ ← 8% forced degree-1 + natural singletons
  0.20 ┤  ██ ██
       │  ██ ██ ██ ← 18% forced degree 2-3
  0.10 ┤  ██ ██ ██ ██ ██ ██
       │  ██ ██ ██ ██ ██ ██ ██ ██ ██
       └──1──2──3──4──5──6──7──8──9──...──► Degree

Without doping: Pure Robust Soliton has fewer low-degree chunks
With doping: Guaranteed steady stream of easily-decodable chunks
```

**Why this works:**

1. **Degree-1 chunks (8%)**: Each singleton directly decodes one block. With ~110% overhead, you receive roughly `0.08 × 1.10 × k = 0.088k` singletons for k blocks. Even if they don't cover every block directly, they seed the peeling process.

2. **Degree 2-3 chunks (18%)**: These quickly become singletons once any referenced block is decoded. They create cascade opportunities.

3. **Combined effect**: The low-degree chunks ensure that every block has multiple paths to decoding. The tail problem is eliminated because there's always fresh low-degree material arriving, not just high-degree chunks waiting for other blocks.

#### Adaptive Throttling for End-Phase Speedup

After the first decode attempt at 110%, if decoding isn't complete, the system switches to adaptive throttling:

```
Progress vs Decode Frequency:

Chunks received:   0%────────100%────110%────115%────120%────►
                   │          │       │       │       │
Decode attempts:   │    (none, just collecting)       │
                   │          │       ▼       ▼       ▼
                   │          │    decode  decode  decode
                   │          │       │       │       │
                   └──────────┴───────┴───────┴───────┘
                    Phase 1: Wait    Phase 2: Frequent attempts
```

**Why this profile is optimal:**

| Phase | Behavior | Rationale |
|-------|----------|-----------|
| 0-110% | No decode attempts | Decoding would fail; save CPU cycles |
| 110% | First full decode | High success probability |
| 110%+ | Decode every 5% (or 10 chunks min) | Quickly finish remaining blocks |

The **5% incremental threshold** (minimum 10 chunks) balances:
- **Responsiveness**: Don't wait too long if only a few blocks remain
- **Efficiency**: Don't decode after every single chunk (wasteful)

#### Max Degree Capping

To prevent pathologically high-degree chunks that waste QR capacity and rarely help decoding:

```
Max Degree = min(
    ADAPTIVE_MULTIPLIER × √k,     // Scale with block count (2.5 × √k)
    MAX_ADAPTIVE_DEGREE,           // Hard cap at 40
    (QR_capacity - overhead - block_size) / 2,  // Fit in QR code (2 bytes per index)
    k                              // No more than the number of blocks
)

Clamped to: MIN_ADAPTIVE_DEGREE (8) ≤ max_degree ≤ MAX_ADAPTIVE_DEGREE (40)
```

| Parameter | Value | Purpose |
|-----------|-------|---------|
| `ADAPTIVE_MULTIPLIER` | 2.5 | Degree scales as 2.5×√k |
| `MIN_ADAPTIVE_DEGREE` | 8 | Floor for small files |
| `MAX_ADAPTIVE_DEGREE` | 40 | Ceiling for large files |

**Rationale**: Very high-degree chunks (e.g., degree 100) are almost useless early in decoding and waste space storing indices. Capping at 40 ensures chunks remain useful while still providing good coverage diversity.

#### Why ~110% Overhead is Needed

Traditional block codes require receiving exactly the same number of encoded symbols as source symbols. Fountain codes are probabilistic:

- **Theoretical minimum**: 100% (k chunks for k blocks)
- **Practical overhead**: ~5-15% extra chunks needed
- **Reason**: Some chunks may not immediately help (high-degree chunks need other blocks first)
- **This system**: Typically completes at ~110% of source size

The overhead varies based on:
- Number of source blocks (more blocks → closer to 100%)
- Degree distribution parameters (doping reduces overhead)
- Order of chunk reception (random is fine due to rateless property)

---

## Binary Data Format

### Chunk Binary Structure

Each fountain chunk is serialized into a compact binary format for QR encoding:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    CHUNK BINARY FORMAT                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Offset   Size    Field                                                    │
│   ─────────────────────────────────────────────────                         │
│   0        2       Magic bytes [0xFF][0xFD]                                 │
│   2        2       Seed (uint16, big-endian)                                │
│   4        1       Degree (uint8)                                           │
│   5        1       NumIndices (uint8)                                       │
│   6        2*N     Block indices (uint16 each, big-endian)                  │
│   ...      8       Part metadata (if part-based mode):                      │
│                      - Current part (uint16, big-endian)                    │
│                      - Total parts (uint16, big-endian)                     │
│                      - Part checksum (uint32, big-endian)                   │
│   ...      var     Chunk data (XORed block content)                         │
│   -4       4       CRC32 checksum (uint32, big-endian)                      │
│                                                                              │
│   Example (single-mode, degree 2):                                          │
│   ┌──┬──┬──┬──┬──┬──┬──┬──┬──┬─────────────────────┬──┬──┬──┬──┐           │
│   │FF│FD│00│2A│02│02│00│00│00│02│   [chunk data]   │CRC32    │           │
│   └──┴──┴──┴──┴──┴──┴──┴──┴──┴─────────────────────┴──┴──┴──┴──┘           │
│    magic  seed deg N  idx0   idx2     payload         checksum              │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Metadata JSON Structure

The first QR code contains the prefix `OFFMETA_v1:` followed by JSON metadata:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    METADATA JSON                                             │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   {                                                                          │
│     "type": "METADATA",                                                     │
│     "mode": "fountain",                                                     │
│     "version": 1,                                                           │
│     "sessionId": 41394,             // Random uint16                        │
│     "fileName": "document.pdf",     // Original filename                    │
│     "fileType": "application/pdf",                                          │
│     "fileSize": 2500000,            // File size in bytes                   │
│     "timestamp": 1767225600000,                                             │
│     "totalSourceBlocks": 2500,      // Blocks in the whole file             │
│     "blockSize": 1000,              // Bytes per block                      │
│     "chunkSize": 1000,              // Same as blockSize                    │
│     "checksumAlg": "crc32",                                                 │
│     "checksum": "e8f4a2b1",         // Whole-file CRC32, 8 hex digits       │
│     "feedbackEnabled": true,        // Interactive mode                     │
│     "partBasedMode": true,          // Same as feedbackEnabled              │
│     "partSize": 1048576             // Bytes per part; Interactive only     │
│   }                                                                         │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Feedback/ACK Formats

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    FEEDBACK FORMATS                                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Part-Complete Feedback (Receiver → Sender):                               │
│   {                                                                         │
│     "type": "FOUNTAIN_FEEDBACK",                                            │
│     "mode": "part-complete",                                                │
│     "sessionId": 41394,                                                     │
│     "sequence": 1,                                                          │
│     "currentPart": 0,                                                       │
│     "totalParts": 3                                                         │
│   }                                                                         │
│                                                                             │
│   Acknowledgment (Sender → Receiver):                                       │
│   {                                                                         │
│     "type": "SENDER_FEEDBACK",                                              │
│     "sessionId": 41394,                                                     │
│     "sequence": 1,                                                          │
│     "command": "acknowledge",                                               │
│     "acknowledgedSequence": 1,                                              │
│     "message": "Part 1 complete. Moving to part 2.",                        │
│     "partTransition": true,                                                 │
│     "newPartIndex": 1                                                       │
│   }                                                                         │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Checksum Verification Layers

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    CHECKSUM LAYERS                                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Layer 1: Per-Chunk CRC32                                                  │
│   └── Validates each QR code's binary data wasn't corrupted                 │
│       └── Reject immediately if checksum fails                              │
│                                                                              │
│   Layer 2: Per-Part CRC32 (part-based mode)                                 │
│   └── Validates reconstructed part data matches expected                    │
│       └── Allows early detection before full file complete                  │
│       └── Lets the decoder drop the part's blocks                           │
│                                                                              │
│   Layer 3: Whole-File CRC32                                                 │
│   └── Final validation of entire reconstructed file                         │
│       └── Catches any assembly errors                                       │
│       └── Confirms transfer integrity                                       │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Streamlined Text Fountain Protocol (Long-Text Mode)

For long text payloads (triggered in the Generate QR flow when text exceeds the single-QR threshold), the app uses a separate self-contained fountain frame protocol:

- **Protocol magic**: `0xF7 0xA2`
- **Single frame type**: every frame carries all metadata needed to decode
- **No bootstrap frame**
- **No feedback/ACK round-trip**

#### Frame structure

```
┌─────────────────────────────────────────────────────────────────────────────┐
│              STREAMLINED TEXT FOUNTAIN FRAME (SELF-CONTAINED)              │
├─────────────────────────────────────────────────────────────────────────────┤
│ Offset  Size     Field                                                     │
│ ─────────────────────────────────────────────────                          │
│ 0       2        Magic bytes [0xF7][0xA2]                                  │
│ 2       1        Version (uint8)                                           │
│ 3       2        Session ID (uint16, big-endian)                           │
│ 5       4        Text byte length (uint32, big-endian)                     │
│ 9       2        Block size (uint16, big-endian)                           │
│ 11      2        Total source blocks (uint16, big-endian)                  │
│ 13      4        Final text CRC32 (uint32, big-endian)                     │
│ 17      4        Seed (uint32, big-endian)                                 │
│ 21      1        Degree (uint8)                                             │
│ 22      1        NumIndices (uint8)                                         │
│ 23      2*N      Indices (uint16 each, big-endian)                         │
│ ...     var      Chunk data                                                 │
│ -4      4        Frame CRC32 (uint32, big-endian)                          │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### Decode behavior for this protocol

Unlike the file-transfer deferred strategy, text frames are decoded immediately:

1. Parse frame structure
2. Verify per-frame CRC32
3. Initialize decoder from frame metadata (if first valid frame)
4. Add chunk to decoder immediately
5. Update progress immediately
6. On completion, validate final text CRC32 before showing output

This mode intentionally favors low interaction and fast completion for small copy/paste payloads. There is no delayed decode window (no 110% collection phase).

#### Diagnostics

- Frames failing CRC are dropped.
- CRC rejects are tracked/logged by the text decoder worker to aid transmission debugging.

---

## Part-Based Mode

### When and Why Parts are Used

Interactive mode divides files into parts to enable:
- **Smaller decoding state**: The receiver holds only the current part's blocks; completed parts are kept as plain bytes until the file is assembled
- **Incremental progress**: Verify parts independently
- **Faster feedback**: Report part completion without waiting for full file
- **Streaming operation**: Start processing while still receiving

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    PART-BASED TRANSFER                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   File: 1.5 MB document                                                     │
│                                                                              │
│   ┌──────────────┬──────────────┬──────────────┐                            │
│   │   Part 0     │   Part 1     │   Part 2     │                            │
│   │   512 KB     │   512 KB     │   476 KB     │                            │
│   └──────────────┴──────────────┴──────────────┘                            │
│                                                                              │
│   Transfer Timeline:                                                         │
│   ───────────────────────────────────────────────────────────►              │
│                                                                              │
│   Part 0: [Encode] ──► [Transfer QRs] ──► [Decode] ──► [Verify ✓]          │
│                                              │                               │
│                               ┌──────────────┘                              │
│                               ▼                                              │
│   Part 1:                [Encode] ──► [Transfer QRs] ──► [Decode] ──► [✓]  │
│                                                            │                │
│                                              ┌─────────────┘                │
│                                              ▼                               │
│   Part 2:                               [Encode] ──► [Transfer] ──► [✓]    │
│                                                                              │
│   Blocks being decoded at any time: one part (512 KB)                       │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Part-Level Checksum Validation

Each part has its own CRC32 checksum, carried in every chunk of that part. When a part's blocks are all decoded:
1. Concatenate blocks for that part
2. Compute CRC32 of part data
3. Compare against expected part checksum
4. If match: part is verified, can notify sender
5. If mismatch: the transfer stops with an error

The last part is not checked on its own: the whole-file checksum covers it.

### Memory Optimization Through Streaming

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    MEMORY LIFECYCLE (DECODER)                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Memory                                                                     │
│     │                                                                        │
│     │    Part 0 blocks                                                      │
│   ▲ │   ┌──────────┐                                                        │
│   │ │   │██████████│ ← Receiving Part 0 chunks                              │
│   │ │   │██████████│                                                        │
│   │ │   └──────────┘                                                        │
│   │ │              ╲                                                         │
│   │ │               ╲ Part 0 verified → blocks released                     │
│   │ │                ╲                                                       │
│   │ │                 ┌──────────┐                                          │
│   │ │                 │██████████│ ← Part 1 blocks                          │
│   │ │                 │██████████│                                          │
│   │ │                 └──────────┘                                          │
│   │ │                            ╲                                           │
│   │ │                             ╲ Part 1 verified → released              │
│   │ │                              ╲                                         │
│   │ │                               ┌──────────┐                            │
│   │ │                               │████████  │ ← Part 2 (smaller)         │
│   │ │                               └──────────┘                            │
│     └───────────────────────────────────────────────────────► Time          │
│                                                                              │
│   Completed parts stay as plain bytes until the file is assembled           │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Part Transition Protocol

When the sender gets the receiver's feedback for a part:
1. Encoder begins generating chunks for the next part
2. Part metadata in chunks updates to indicate the new part number
3. Sender shows an ACK naming the new part
4. Receiver scans the ACK and starts decoding the new part

---

## Feedback Mechanism

### Overview

Feedback enables coordination between sender and receiver for part-based transfers. The sender can receive feedback either by **scanning QR codes with a camera** or through **manual input** - making feedback work on any device, with or without a camera.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    FEEDBACK SYSTEM                                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   SENDER                                    RECEIVER                         │
│   ┌──────────────┐                         ┌──────────────┐                 │
│   │              │   Data QR Stream        │              │                 │
│   │   Display    │ ═══════════════════►    │   Camera     │                 │
│   │              │                         │              │                 │
│   │  ┌────────┐  │                         │              │                 │
│   │  │ Camera │  │   Feedback QR           │   Display    │                 │
│   │  │   OR   │  │ ◄═══════════════════    │  (feedback)  │                 │
│   │  │ Manual │  │                         │              │                 │
│   │  │ Input  │  │                         │              │                 │
│   │  └────────┘  │                         │              │                 │
│   └──────────────┘                         └──────────────┘                 │
│                                                                              │
│   Feedback enables:                                                          │
│   • Part completion notification → Sender advances to next part             │
│   • Sender displays ACK → Receiver moves to next part                       │
│                                                                              │
│   Two input methods for sender:                                              │
│   • Camera scan: Point camera at receiver's feedback QR                     │
│   • Manual input: Type confirmation code shown on receiver's screen         │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Sender Input Methods

The sender can receive feedback information through two methods:

| Method | When to Use | How It Works |
|--------|-------------|--------------|
| **Camera Scan** | Sender has working camera | Point camera at receiver's amber feedback QR card |
| **Manual Input** | No camera, or camera not working | Type the short confirmation code displayed on receiver's screen |

Both methods provide the same information to the sender and trigger identical acknowledgment flows.

### Part-Complete Feedback Flow

```mermaid
flowchart TD
    A[Receiver completes part] --> B[Verify part checksum]
    B --> C{Checksum valid?}
    C -->|No| D[Stop the transfer<br/>Report error]
    C -->|Yes| E[Generate feedback QR<br/>+ confirmation code]
    E --> F[Display feedback card]
    F --> G{Sender input method?}
    G -->|Camera| H[Sender scans QR]
    G -->|Manual| I[Sender types code]
    H --> J[Sender generates ACK QR]
    I --> J
    J --> K[Sender displays ACK]
    K --> L[Receiver scans ACK]
    L --> M[Both advance to next part]

    style A fill:#e1f5fe
    style E fill:#fff3e0
    style J fill:#c8e6c9
    style M fill:#c8e6c9
```

**Step-by-step:**

1. **Receiver completes part**: All blocks for the current part are decoded, and it isn't the last one
2. **Checksum verification**: Computed CRC32 compared against expected value
3. **Feedback generation**: Receiver displays:
   - Amber QR code containing part completion data
   - Short confirmation code (e.g., "A3-F9") for manual entry
4. **Sender receives feedback** (one of two methods):
   - **Camera**: Scans the amber feedback QR
   - **Manual**: Clicks "Manual Input" and types the confirmation code
5. **Sender generates ACK**: Creates acknowledgment QR with part transition info
6. **Receiver scans ACK**: Confirms sender received feedback, both advance

### Manual Input Details

When the sender doesn't have a camera (or prefers not to use it):

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    MANUAL INPUT FLOW                                         │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   RECEIVER SCREEN                         SENDER SCREEN                      │
│   ┌─────────────────────┐                ┌─────────────────────┐            │
│   │                     │                │                     │            │
│   │  [Feedback QR]      │                │  Manual Input Mode  │            │
│   │                     │    visually    │                     │            │
│   │  Confirmation Code: │ ───────────►   │  Enter code: [____] │            │
│   │      A3-F9          │   (side by     │                     │            │
│   │                     │    side)       │  [Submit]           │            │
│   └─────────────────────┘                └─────────────────────┘            │
│                                                                              │
│   Sender looks at receiver's screen and types the code.                     │
│   Devices are typically side-by-side during transfer.                       │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Confirmation code properties:**
- Four hexadecimal digits with a hyphen, for easy typing
- A CRC16 of the feedback: session ID, sequence number, part index, part count and message type
- Validates that the correct feedback is being acknowledged

### ACK Protocol

After receiving feedback (via camera or manual input), the sender displays an ACK QR:

1. **Sender processes feedback**: Validates session ID and sequence
2. **Sender advances encoder**: Moves to next part (if applicable)
3. **Sender displays ACK QR**: Green card with acknowledgment
4. **Receiver scans ACK**: Confirms feedback was received
5. **Both continue**: Receiver resumes data scanning, sender resumes QR stream

**Why ACK is important:**
- Without ACK, receiver doesn't know if sender advanced to next part
- Prevents receiver from generating duplicate feedback
- Ensures synchronized part transitions

---

## Performance Characteristics

### Computational Complexity

| Operation | Time Complexity | Notes |
|-----------|-----------------|-------|
| Chunk generation | O(degree) | Typically 1-40 XOR operations |
| Chunk parsing | O(1) | Fixed header parsing |
| Add chunk to decoder | O(degree) | Index lookups and XOR |
| Belief propagation step | O(chunks × avg_degree) | Amortized across all chunks |
| Full decode | O(n × avg_degree) | Where n = total chunks received |

### Memory Usage Patterns

| Component | Memory | Mode |
|-----------|--------|------|
| Encoder - blocks | O(file_size) | Both modes; part-based mode also keeps the original file |
| Decoder - decoded blocks | O(file_size) | Single mode |
| Decoder - decoded blocks | O(part_size) | Part-based mode, plus the completed parts' bytes |
| Decoder - pending chunks | O(pending_count × block_size) | Cleared as blocks decode |
| Decoder - chunk indices | O(pending_count × avg_degree) | Metadata for pending |

### Scanning Rates and FPS Considerations

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    SCANNING PERFORMANCE                                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   Display FPS vs Scan Rate:                                                 │
│                                                                              │
│   Display: ▓▓░░▓▓░░▓▓░░▓▓░░▓▓░░  (QR changes at N fps)                     │
│   Camera:  ──●───●───●───●───●──  (captures at M fps)                       │
│                                                                              │
│   If display FPS > camera FPS: Some QRs missed (OK with fountain codes)     │
│   If display FPS < camera FPS: Same QR scanned multiple times (deduplicated)│
│                                                                              │
│   Optimal: Display FPS ≈ Camera FPS for maximum throughput                  │
│                                                                              │
│   Typical rates:                                                             │
│   • QR display: 25 FPS by default (1-60)                                    │
│   • Camera capture: 15-30 FPS                                               │
│                                                                              │
│   Throughput = chunks/sec × chunk_data_size                                 │
│   Upper limit: 25 chunks/sec × 1000 bytes = 25 KB/sec                       │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Configuration Options

### Encoder Tuning Parameters

| Parameter | Default | Valid Range | Description |
|-----------|---------|-------------|-------------|
| `block_size` | 1000 bytes | Positive int | Size of each source block. Too small = high overhead; too large = memory/latency issues |
| `c` | 0.2 | >0 (typical 0.01–1.0) | Robust Soliton constant; influences spike magnitude in degree distribution |
| `delta` | 0.01 | (0, 1) (typical 1e-6–0.1) | Failure probability parameter; lower = more reliable but higher overhead |
| `degree1_rate` | 0.08 (8%) | [0, 1] | Probability of forcing degree-1 chunks. Sum with `low_degree_rate` must be ≤1.0 |
| `low_degree_rate` | 0.18 (18%) | [0, 1] | Probability of forcing degree 2-3 chunks. Sum with `degree1_rate` must be ≤1.0; remaining probability uses higher degrees from Robust Soliton |
| `seed_offset` | from the timestamp | Non-negative int | Session-unique integer/nonce to offset chunk seeds for transfer isolation |

### QR Capacity Constraints

| Parameter | Default | Description |
|-----------|---------|-------------|
| `max_qr_data_size` | 1000 bytes | Largest chunk a QR code should hold. The file sender passes 1771: 60% of the 2953 bytes a version 40-L code can hold |
| `fixed_overhead` | 10 bytes | Header bytes per chunk (magic 2 + seed 2 + degree 1 + numIndices 1 + CRC32 4) |
| `part_overhead` | 0 bytes | Room to allow for the 8 bytes of part metadata (currentPart 2 + totalParts 2 + partChecksum 4) when capping the degree |

A chunk always carries one block, so its size is `fixed_overhead + part metadata + (degree × 2) + block_size`. The largest degree, 40, gives 10 + 8 + 80 + 1000 = 1098 bytes, well inside the 1771 the file sender allows.

### Part Size Options

Interactive mode lets the sender choose the part size. One-Way mode has no parts.

| Part Size | Notes |
|-----------|-------|
| 1 MB | Default |
| 512 KB | Advanced option |
| 256 KB | Advanced option |
| 32 KB | Advanced option, for testing |

### Decoder Tuning Parameters

| Parameter | Default | Description |
|-----------|---------|-------------|
| `decode_throttle_count` | 10 | Chunks to accumulate before running decode |
| `adaptive_throttle_percentage` | 0.05 (5%) | Incremental decode threshold |
| `min_incremental_chunks` | 10 | Minimum chunks for incremental decode attempt |

---

## Summary

The offline file transfer system combines fountain codes with QR-based visual communication to enable network-free file sharing. Key architectural decisions include:

1. **Rateless fountain codes** allow flexible, order-independent chunk reception
2. **WebAssembly core** provides near-native performance in browsers
3. **Web Workers** keep the UI responsive during heavy encoding/decoding
4. **Part-based mode** decodes and verifies a file one part at a time
5. **Layered checksums** ensure data integrity at multiple levels
6. **Bidirectional feedback** tells the sender when to move to the next part

A sender without a camera can type in the receiver's confirmation code instead of scanning it. One-Way mode needs no feedback at all.
