# Home Weather Observatory

A responsive weather monitoring and historical analysis dashboard using data from ThingSpeak channels. 

## Features

- **Real-time monitoring** of temperature, humidity, dew point, and battery status
- **Historical analysis** with multiple interval selectors (today, yesterday, last 24h, 7d, 30d, custom, all time)
- **Interactive charts** with zoom, tooltips, and min/max markers
- **Auto-refresh** every 5 minutes with manual refresh option
- **Simple authentication** using ThingSpeak Channel ID and Read API Key
- **Remember device option** using localStorage
- **Settings panel** for managing multiple channels
- **Light/dark themes** with automatic system preference
- **CSV export** for selected intervals
- **Responsive design** for mobile and desktop
- **Configuration-driven** architecture for easy extensibility
- **Fully static** - no backend, no Firebase, no Cloudflare Worker required

## Prerequisites

- Node.js 20+
- npm
- ThingSpeak channel with Read API Key

## Quick Start

### 1. ThingSpeak Setup

1. Create a channel at [thingspeak.com](https://thingspeak.com)
2. Configure fields:
   - Field 1: Temperature (°C)
   - Field 2: Relative humidity (%)
   - Field 3: Battery low (0 or 1)
   - Field 4: Sensor ID
3. Note your **Channel ID** and **Read API Key** (from API Keys tab)

### 2. Local Development

1. Clone this repository and install dependencies:
   ```bash
   npm install
   ```

2. Run the development server:
   ```bash
   npm run dev
   ```

3. Open http://localhost:5173 in your browser

4. Enter your ThingSpeak Channel ID and Read API Key when prompted

5. Optionally check "Remember this device" to save credentials locally

### 3. Deploy to GitHub Pages

1. Push your code to GitHub
2. Enable GitHub Pages:
   - Go to repository Settings > Pages
   - Source: GitHub Actions
3. Push to main branch to trigger deployment

The dashboard will be available at `https://your-username.github.io/your-repo-name/`

## Usage

### First Connection

1. Open the dashboard
2. Enter your ThingSpeak Channel ID
3. Enter your Read API Key
4. Check "Remember this device" to save credentials locally (optional)
5. Click "Connect"

### Managing Channels

1. Click "Settings" in the header
2. View your configured channels
3. Click "Remove" to delete a channel
4. Click "Add Channel" to configure a new one

### Logout

Click "Logout" to clear stored credentials and return to the connection screen.

## Configuration

The dashboard uses a configuration-driven architecture for easy extensibility. Edit `src/config.ts` to:

- Add new measurement types
- Configure colors and precision
- Set aggregation methods
- Define sensor field mappings

## Adding More Sensors

To add additional ThingSpeak channels, use the Settings panel in the dashboard. For programmatic configuration, edit `src/config.ts` to define additional sensor configurations.

## Adding New Measurements

The configuration-driven architecture supports adding new measurement types:

1. Add measurement configuration to `MEASUREMENTS` in `src/config.ts`
2. Add field mapping to sensor configuration
3. Update dashboard UI in `src/app.ts` to display the new measurement
4. Add derived calculation function in `src/calculations.ts` if needed

## Security Notes

- **Read API Keys only**: The dashboard only uses Read API Keys, which cannot modify your ThingSpeak data
- **Client-side storage**: Credentials are stored in localStorage when "Remember this device" is checked
- **No backend**: This is a fully static application with no server-side components
- **HTTPS recommended**: When deploying, use HTTPS to protect credentials in transit
- **Private channels**: This approach works with both public and private ThingSpeak channels

## Development

Build for production:
```bash
npm run build
```

Preview production build:
```bash
npm run preview
```

## License

MIT
