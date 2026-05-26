import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

type OpenMeteoGeocodeResult = {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
};

type OpenMeteoGeocodingResponse = {
  results: OpenMeteoGeocodeResult[];
};

type OpenMeteoCurrentWeather = {
  time: string;
  temperature: number;
  windspeed: number;
  winddirection: number;
  weathercode: number;
  is_day: number;
  interval: number;
};

type OpenMeteoForecastResponse = {
  latitude: number;
  longitude: number;
  timezone?: string;
  current_weather?: OpenMeteoCurrentWeather;
};

const WEATHER_CODE_TO_DESCRIPTION_PT: Record<number, string> = {
  0: 'Céu limpo',
  1: 'Predominantemente limpo',
  2: 'Parcialmente nublado',
  3: 'Nublado',
  45: 'Neblina',
  48: 'Neblina depositando rime',
  51: 'Garoço fraco (chuvisco)',
  53: 'Garoço moderado (chuvisco)',
  55: 'Garoço forte (chuvisco)',
  56: 'Garoço fraco congelante (chuvisco)',
  57: 'Garoço forte congelante (chuvisco)',
  61: 'Chuva fraca',
  63: 'Chuva moderada',
  65: 'Chuva forte',
  66: 'Chuva congelante fraca',
  67: 'Chuva congelante forte',
  71: 'Neve fraca',
  73: 'Neve moderada',
  75: 'Neve forte',
  77: 'Grãos de neve',
  80: 'Pancadas de chuva fracas',
  81: 'Pancadas de chuva moderadas',
  82: 'Pancadas de chuva violentas',
  85: 'Pancadas de neve fracas',
  86: 'Pancadas de neve fortes',
  95: 'Tempestade',
  96: 'Tempestade com pequeno granizo',
  99: 'Tempestade com granizo forte',
};

function getQueryString(req: Request, key: string): string | undefined {
  const value = req.query[key];
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

function parseFiniteNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const num = Number.parseFloat(value);
  return Number.isFinite(num) ? num : undefined;
}

app.get('/health', (req: Request, res: Response) => {
  void req
  res.json({ 
    status: 'healthy',
    timestamp: new Date().toISOString()
  });
});

app.get('/weather', async (req: Request, res: Response) => {
  try {
    const cityRaw = getQueryString(req, 'city');
    const latitudeRaw = getQueryString(req, 'latitude');
    const longitudeRaw = getQueryString(req, 'longitude');

    const city = cityRaw?.trim();
    const latitude = parseFiniteNumber(latitudeRaw);
    const longitude = parseFiniteNumber(longitudeRaw);

    let resolvedName = 'Localização atual';
    let resolvedLatitude: number | undefined;
    let resolvedLongitude: number | undefined;
    let resolvedCountry: string | undefined;

    if (city) {
      const geocodingUrl = new URL(
        'https://geocoding-api.open-meteo.com/v1/search',
      );
      geocodingUrl.searchParams.set('name', city);
      geocodingUrl.searchParams.set('count', '1');
      geocodingUrl.searchParams.set('language', 'pt');
      geocodingUrl.searchParams.set('format', 'json');

      const geocodingRes = await fetch(geocodingUrl.toString());
      if (!geocodingRes.ok) {
        return res.status(502).json({
          error: 'Falha ao consultar geocoding',
          message: `Open-Meteo retornou ${geocodingRes.status}`,
        });
      }

      const geocodingData = (await geocodingRes.json()) as OpenMeteoGeocodingResponse;
      const first = geocodingData.results?.[0];
      if (!first) {
        return res.status(404).json({
          error: 'Cidade não encontrada',
          message: 'Não foi possível converter a cidade para coordenadas.',
        });
      }

      resolvedName = first.name;
      resolvedLatitude = first.latitude;
      resolvedLongitude = first.longitude;
      resolvedCountry = first.country;
    } else if (latitude !== undefined && longitude !== undefined) {
      resolvedLatitude = latitude;
      resolvedLongitude = longitude;
    } else {
      return res.status(400).json({
        error: 'Parâmetros inválidos',
        message: 'Informe uma `city` ou `latitude` e `longitude`.',
      });
    }

    if (resolvedLatitude === undefined || resolvedLongitude === undefined) {
      return res.status(500).json({
        error: 'Erro interno',
        message: 'Não foi possível determinar coordenadas para consultar o clima.',
      });
    }

    const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
    forecastUrl.searchParams.set('latitude', String(resolvedLatitude));
    forecastUrl.searchParams.set('longitude', String(resolvedLongitude));
    forecastUrl.searchParams.set('current_weather', 'true');
    forecastUrl.searchParams.set('timezone', 'auto');

    const forecastRes = await fetch(forecastUrl.toString());
    if (!forecastRes.ok) {
      return res.status(502).json({
        error: 'Falha ao consultar clima',
        message: `Open-Meteo retornou ${forecastRes.status}`,
      });
    }

    const forecastData = (await forecastRes.json()) as OpenMeteoForecastResponse;
    const current = forecastData.current_weather;
    if (!current) {
      return res.status(502).json({
        error: 'Dados indisponíveis',
        message: 'Open-Meteo não retornou dados de clima atual.',
      });
    }

    const weatherCode = current.weathercode;
    const description =
      WEATHER_CODE_TO_DESCRIPTION_PT[weatherCode] ??
      `Condição (código ${weatherCode})`;

    return res.json({
      location: {
        name: resolvedName,
        country: resolvedCountry,
        latitude: resolvedLatitude,
        longitude: resolvedLongitude,
      },
      timezone: forecastData.timezone,
      current: {
        time: current.time,
        temperatureC: current.temperature,
        windSpeedKmh: current.windspeed,
        windDirectionDeg: current.winddirection,
        weatherCode,
        isDay: current.is_day === 1,
        description,
      },
    });
  } catch (err: unknown) {
    if (err instanceof Error) {
      return res.status(500).json({ error: 'Erro interno', message: err.message });
    }
    return res.status(500).json({ error: 'Erro interno', message: 'Erro desconhecido' });
  }
});

app.use((err: Error, req: Request, res: Response, next: any) => {
  void req
  void next
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Something went wrong!',
    message: err.message 
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`⚡️[server]: Server is running at http://localhost:${PORT}`);
});