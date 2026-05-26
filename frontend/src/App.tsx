import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'

const API_BASE_URL = 'http://localhost:3000'

/** Texto exibido no campo quando usamos apenas GPS (não é nome de cidade). */
const GEO_LOCATION_LABEL = 'Localização atual'

const DEFAULT_CITY = 'São Paulo'

type WeatherResponse = {
  location: {
    name: string
    country?: string
    latitude: number
    longitude: number
  }
  timezone?: string
  current: {
    time: string
    temperatureC: number
    windSpeedKmh: number
    windDirectionDeg: number
    weatherCode: number
    isDay: boolean
    description: string
  }
}

function degToCardinal(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const idx = Math.round(normalized / 45) % 8
  return dirs[idx] ?? 'N'
}

function App() {
  const [cityInput, setCityInput] = useState<string>(DEFAULT_CITY)
  const [weather, setWeather] = useState<WeatherResponse | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const manuallyEditedRef = useRef(false)
  const lastGeoCoordsRef = useRef<{ latitude: number; longitude: number } | null>(null)

  const loadWeather = useCallback(
    async (params: { city?: string; latitude?: number; longitude?: number }) => {
      const url = new URL(`${API_BASE_URL}/weather`)
      if (params.city) url.searchParams.set('city', params.city)
      if (params.latitude !== undefined && params.longitude !== undefined) {
        url.searchParams.set('latitude', params.latitude.toString())
        url.searchParams.set('longitude', params.longitude.toString())
      }

      setStatus('loading')
      setErrorMessage(null)

      const res = await fetch(url.toString())
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { message?: string }
          | null
        throw new Error(body?.message ?? `Falha ao obter clima (${res.status}).`)
      }

      const data = (await res.json()) as WeatherResponse
      setWeather(data)
      setStatus('idle')
    },
    [],
  )

  const formattedLocation = useMemo(() => {
    if (!weather) return ''
    const country = weather.location.country ? `, ${weather.location.country}` : ''
    return `${weather.location.name}${country}`
  }, [weather])

  const onSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault()
      const city = cityInput.trim()
      if (!city) return

      manuallyEditedRef.current = true
      try {
        if (city === GEO_LOCATION_LABEL && lastGeoCoordsRef.current) {
          const { latitude, longitude } = lastGeoCoordsRef.current
          await loadWeather({ latitude, longitude })
          return
        }
        await loadWeather({ city })
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Erro ao buscar clima.'
        setErrorMessage(message)
        setStatus('error')
      }
    },
    [cityInput, loadWeather],
  )

  useEffect(() => {
    void loadWeather({ city: DEFAULT_CITY }).catch((err) => {
      const message = err instanceof Error ? err.message : 'Erro ao buscar clima.'
      setErrorMessage(message)
      setStatus('error')
    })
  }, [loadWeather])

  useEffect(() => {
    if (!navigator.geolocation) return
    if (cityInput.trim().length > 0) return

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (manuallyEditedRef.current) return
        const { latitude, longitude } = pos.coords
        lastGeoCoordsRef.current = { latitude, longitude }
        setCityInput(GEO_LOCATION_LABEL)
        void loadWeather({ latitude, longitude }).catch((err) => {
          const message = err instanceof Error ? err.message : 'Erro ao buscar localização.'
          setErrorMessage(message)
          setStatus('error')
        })
      },
      () => {
        // Silenciosamente ignora falha de geolocation
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }, [cityInput, loadWeather])

  return (
    <div className="min-h-screen bg-blue-600 flex flex-col items-center justify-start py-12 gap-6">
      <h1 className="text-4xl sm:text-6xl font-bold text-foreground">Painel de Clima</h1>

      <div className="w-full max-w-2xl bg-card text-card-foreground rounded-lg border shadow-sm p-6">
        <form className="flex gap-3" onSubmit={onSubmit}>
          <input
            value={cityInput}
            onChange={(e) => {
              manuallyEditedRef.current = true
              setCityInput(e.target.value)
            }}
            className="flex-1 h-10 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
            placeholder="Digite uma cidade (ex: São Paulo)"
            inputMode="search"
            aria-label="Cidade"
          />
          <Button type="submit" disabled={status === 'loading' || cityInput.trim().length === 0}>
            {status === 'loading' ? 'Buscando...' : 'Buscar'}
          </Button>
        </form>

        {errorMessage ? (
          <div className="mt-4 text-sm text-destructive">{errorMessage}</div>
        ) : null}

        {weather ? (
          <div className="mt-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-lg font-semibold">{formattedLocation}</div>
                <div className="text-sm text-muted-foreground">
                  Atualizado em: {weather.current.time} {weather.timezone ? `(${weather.timezone})` : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-5xl font-bold leading-none">
                  {weather.current.temperatureC.toFixed(1)}°C
                </div>
                <div className="text-sm text-muted-foreground">
                  {weather.current.isDay ? 'Dia' : 'Noite'}
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-md bg-secondary/50 p-3 border border-border">
                <div className="text-sm font-medium">Condição</div>
                <div className="text-sm text-muted-foreground">{weather.current.description}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  Código: {weather.current.weatherCode}
                </div>
              </div>

              <div className="rounded-md bg-secondary/50 p-3 border border-border">
                <div className="text-sm font-medium">Vento</div>
                <div className="text-sm text-muted-foreground">
                  {weather.current.windSpeedKmh.toFixed(1)} km/h {degToCardinal(weather.current.windDirectionDeg)} (
                  {weather.current.windDirectionDeg.toFixed(0)}°)
                </div>
              </div>
            </div>
          </div>
        ) : status === 'loading' ? (
          <div className="mt-6 text-sm text-muted-foreground">
            Carregando clima de {DEFAULT_CITY}…
          </div>
        ) : (
          <div className="mt-6 text-sm text-muted-foreground">
            Digite uma cidade para ver o clima atual. Se o campo estiver vazio e você permitir, a página tenta usar sua
            localização.
          </div>
        )}
      </div>
    </div>
  )
}

export default App
