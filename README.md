# QR Secure Share

Offline file transfer and QR code generation. Share files between devices using animated QR codes with no internet required.

**Demo: [qrsecure.app](https://qrsecure.app/)**

## Features

### Text QR Generator
- Generate QR codes from text or URLs
- Text too long for one code is shown as an animated stream of codes

### Offline File Transfer
- Transfer files using QR codes only - no internet, servers, or third-party services
- Fountain codes (LT codes) for robust large file transfers with error correction
- Interactive mode, up to 5 MB: the receiver tells the sender when each part has arrived, by QR code or a short typed code
- One-Way mode, up to 2 MB: the sender streams codes with nothing sent back
- CRC32 checksums for data integrity verification

### QR Scanner
- Camera-based scanning with rxing-reader WASM
- Image upload support

## Tech Stack

- **Frontend**: React 19 + TypeScript + Vite
- **Styling**: Tailwind CSS + Radix UI
- **QR Scanning**: `@andrewtheguy/rxing-wasm` from [rxing-reader](https://github.com/andrewtheguy/rxing-reader)
- **QR Generation**: `@andrewtheguy/fast-qr-wasm` from [fast_qr](https://github.com/andrewtheguy/fast_qr)
- **Binary QR Transport**: Fountain transfer worker path only (raw byte mode)
- **Fountain Codes**: Custom Rust/WASM implementation ([architecture docs](docs/fountain-code-architecture.md))

## Prerequisites

- [Bun](https://bun.sh) (the version in `packageManager` in `package.json`)
- [rustup](https://rustup.rs); `wasm/fountain/rust-toolchain.toml` pins the
  toolchain and the `wasm32-unknown-unknown` target, and `wasm-pack` comes from
  the devDependencies

## Installation

```bash
# Clone and install
git clone <repository-url>
cd qrcodesecureshare
bun install

# Build the fountain WASM module (once, and after every change under wasm/)
bun run build:wasm

# Development
bun run dev

# Production build (builds the WASM module first)
bun run build
```

## Usage

### Generate QR Code
1. Go to "Generate QR" tab
2. Enter text or URL
3. Download the QR code as an SVG, or scan it from the screen

### Scan QR Code
1. Go to "Scan QR" tab
2. Use camera or upload an image
3. Scanned data is displayed and can be copied

### Send File (Offline Transfer)
1. Go to "Send File" tab
2. Select a file to transfer
3. Choose Interactive (recommended) or One-Way
4. Let the receiver scan the metadata QR code, then the animated QR codes
5. In Interactive mode, scan or type in the code the receiver shows after each part

### Receive File
1. Go to "Send File" > "Offline Receive"
2. Scan the metadata QR code from sender
3. Continue scanning animated QR codes until transfer completes
4. Download the reconstructed file

## Project Structure

```
src/
├── components/
│   ├── GenerateQR.tsx      # Text/URL QR generator
│   ├── Scan.tsx            # QR scanner (camera/upload)
│   ├── OfflineTransfer.tsx # File transfer workflow
│   ├── fountain_qr/        # Fountain code transfer UI
│   └── ui/                 # Shared UI components (shadcn)
├── utils/                  # WASM bindings and helpers
└── workers/                # Web Workers (QR scanning, decoding)

wasm/
└── fountain/               # LT fountain codes implementation (Rust → WASM)
```

## Performance

- QR decoding runs in Web Workers (two while receiving a file, otherwise one).
  Each reads one camera frame at a time and skips to the newest frame when it
  frees up.
- The file-transfer receiver offers every new camera frame; the other scanners
  read at most 8 to 10 frames per second.
- Phones ask the camera for a lower resolution while receiving a file.

Planned work is in [docs/roadmap.md](docs/roadmap.md).

## Security

- **Offline by design**: No servers or internet required for file transfers
- **Local processing**: All QR operations happen in-browser via WebWorkers
- **No intermediaries**: Data stays on participating devices only
- **Integrity checks**: CRC32 checksums catch corrupted or incomplete transfers
- **Not encrypted**: Anyone who can see or record the sender's screen can read
  the data in the QR codes

## Development

```bash
# Run development server
bun run dev

# Rust tests and clippy for wasm/fountain
bun run test
bun run clippy

# Lint (Biome) and type-check
bun run lint
bunx tsc -b

# Format with Biome (TypeScript, CSS, JSON) and cargo fmt (wasm/fountain),
# applying Biome's safe fixes; format:check only reports
bun run format
bun run format:check

# Build WASM only
bun run build:wasm
```

The QR reader WASM is built and published from
[andrewtheguy/rxing-reader](https://github.com/andrewtheguy/rxing-reader); this
app consumes it as the pinned package `@andrewtheguy/rxing-wasm`. The QR
generator WASM is built and published from
[andrewtheguy/fast_qr](https://github.com/andrewtheguy/fast_qr); this app
consumes it as the pinned package `@andrewtheguy/fast-qr-wasm`. Both are
pulled in as GitHub release tarball URLs declared in `package.json`; to move to
a new release, run `bun add <release tarball URL>`. `bun run build:wasm` builds
only the in-repo `wasm/fountain` crate.

## Deployment

```bash
# Build for production
bun run build

# Preview build locally
bun run preview

# Deploy dist/ folder to any static hosting
```

`public/robots.txt` welcomes search engines and AI crawlers, `public/sitemap.xml`
lists the pages to index, and `public/llms.txt` describes the app for language
models, which mostly don't run JavaScript and find no text in the pages. Update
`llms.txt` when what it says changes, and both when a page is added.

`.github/workflows/format.yml` runs `bun run format:check` when started by
hand (`gh workflow run format.yml --ref <branch>`).

### Cloudflare Workers

The site is static files with no Worker script; `wrangler.jsonc` says how they
are served, and at which domain. To deploy from Git, create a Worker named
`qrcodesecureshare` from the repository with Workers Builds:

- Build command: `bun install --frozen-lockfile && bun run build:cloud`
- Deploy command: `bunx wrangler deploy`
- Build variable: `BUN_VERSION` set to the version in `packageManager` in
  `package.json`

How that build gets its tools:

- `cloud_build.sh` installs rustup with no default toolchain, runs
  `rustup toolchain install` in `wasm/fountain` to get the toolchain and target
  its `rust-toolchain.toml` pins, then runs `bun run build`.
- `wasm-pack` downloads its binary in a postinstall script, which Bun runs only
  because `package.json` lists it in `trustedDependencies`.

To deploy from a checkout, log in once with `bunx wrangler login`, then:

```bash
bun run build && bunx wrangler deploy
```

## License

MIT License - see LICENSE file for details.
