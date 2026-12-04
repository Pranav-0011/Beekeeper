import React, { useState, useEffect } from 'react';
import {
  Thermometer,
  Droplets,
  Scale,
  RefreshCw,
  CheckCircle2,
  Code,
  Sparkles,
  Info,
  Clock,
  Activity,
  Cpu,
  AlertTriangle,
} from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { iotApi, beekeepingApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { IoTDevice } from '../types';

interface IoTDashboardProps {
  onNavigate: (view: string, param?: string) => void;
}

export const IoTDashboard: React.FC<IoTDashboardProps> = () => {
  const { user } = useAuth();
  const [devices, setDevices] = useState<IoTDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<IoTDevice | null>(null);
  const [telemetry, setTelemetry] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationNotice, setSimulationNotice] = useState<string | null>(null);
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [apiaries, setApiaries] = useState<any[]>([]);
  const [regForm, setRegForm] = useState({ device_serial: '', device_name: '', apiary_id: '' });
  const [issuedKeyNotice, setIssuedKeyNotice] = useState<string | null>(null);

  const loadDevices = async () => {
    setIsLoading(true);
    try {
      const data = await iotApi.getDevices();
      setDevices(data);
      if (data.length > 0) {
        const current = selectedDevice
          ? data.find((d: IoTDevice) => d.id === selectedDevice.id) || data[0]
          : data[0];
        setSelectedDevice(current);
        const tel = await iotApi.getTelemetryHistory(current.id);
        setTelemetry(tel);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDevices();
    if (user && (user.role === 'beekeeper' || user.role === 'admin')) {
      beekeepingApi.getApiaries().then((aps) => {
        setApiaries(aps);
        if (aps.length > 0) setRegForm((p) => ({ ...p, apiary_id: String(aps[0].id) }));
      }).catch(() => {});
    }
  }, [user]);

  const handleDeviceChange = async (dev: IoTDevice) => {
    setSelectedDevice(dev);
    try {
      const tel = await iotApi.getTelemetryHistory(dev.id);
      setTelemetry(tel);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSimulatePulse = async () => {
    if (!selectedDevice) return;
    setIsSimulating(true);
    try {
      const result = await iotApi.simulatePulse(selectedDevice.id);
      setSimulationNotice(
        `DEMO/SIMULATED pulse generated: Temp ${result.temperature_c}°C, Humidity ${result.humidity_percent}%, Weight ${result.weight_kg} kg.`
      );
      setTimeout(() => setSimulationNotice(null), 5000);
      await loadDevices();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSimulating(false);
    }
  };

  const latest = selectedDevice?.latest_reading;
  const isHardwareConnected = Boolean(telemetry?.is_hardware_connected ?? selectedDevice?.is_hardware_connected);
  const isSimulated = !isHardwareConnected;
  const hiveStatus = telemetry?.hive_status || selectedDevice?.hive_status || 'Optimal (Demo Baseline)';
  const rawLastUpdated = telemetry?.last_updated || latest?.timestamp || selectedDevice?.last_updated || selectedDevice?.last_seen;
  const formattedLastUpdated = rawLastUpdated ? new Date(rawLastUpdated).toLocaleString() : 'Not Yet Updated';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E3DC]">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-3xl font-bold text-[#18241E]">
              Smart Hive Monitor
            </h1>
            <span
              className={`px-3 py-0.5 rounded-full text-[11px] font-semibold border ${
                isSimulated
                  ? 'bg-[#FDF9F0] border-[#F3E2BA] text-[#936110]'
                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              }`}
            >
              {isSimulated ? 'Demo Mode' : 'Live Sensor'}
            </span>
          </div>
          <p className="text-xs text-[#5E6661] mt-1">
            Hive temperature, humidity, and weight telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && (user.role === 'beekeeper' || user.role === 'admin') && (
            <button
              onClick={() => {
                setIssuedKeyNotice(null);
                setRegisterModalOpen(true);
              }}
              className="hc-btn-primary"
            >
              + Add Device
            </button>
          )}
          <button
            onClick={handleSimulatePulse}
            disabled={isSimulating || !selectedDevice}
            className="hc-btn-secondary"
          >
            <Sparkles className="w-4 h-4 text-[#B67B17]" />
            <span>{isSimulating ? 'Generating...' : 'Simulate Reading'}</span>
          </button>
          <button
            onClick={loadDevices}
            className="p-2.5 rounded-xl bg-white border border-[#D5D2C8] text-[#18241E] hover:border-[#D19428]"
            title="Refresh telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {isSimulated && (
        <div className="px-4 py-2.5 rounded-xl bg-[#FDF9F0] border border-[#F3E2BA] text-xs text-[#754D0D] flex items-center space-x-2">
          <Info className="w-4 h-4 text-[#B67B17] flex-shrink-0" />
          <span>Showing simulated readings. Connect an ESP32 node to switch to live hardware data.</span>
        </div>
      )}

      {simulationNotice && (
        <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#18241E] text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{simulationNotice}</span>
        </div>
      )}

      {registerModalOpen && (
        <div className="p-5 rounded-2xl bg-white border border-sage-200 shadow-soft space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-base font-bold text-forest-900">Register Physical ESP32 Sensor Node</h3>
            <button onClick={() => setRegisterModalOpen(false)} className="text-sage-600 font-bold">Close</button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await iotApi.registerDevice({
                  device_serial: regForm.device_serial,
                  device_name: regForm.device_name,
                  apiary_id: Number(regForm.apiary_id),
                });
                setIssuedKeyNotice(`Registered ${res.device_serial}. Device API Key (save securely): ${res.api_key}`);
                setRegForm((p) => ({ ...p, device_serial: '', device_name: '' }));
                await loadDevices();
              } catch (err: any) {
                setIssuedKeyNotice(`Error: ${err?.message || 'Registration failed.'}`);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block font-semibold mb-1">Device Serial</label>
              <input
                type="text"
                required
                placeholder="ESP32-HIVE-009"
                value={regForm.device_serial}
                onChange={(e) => setRegForm({ ...regForm, device_serial: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-sage-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Device Label</label>
              <input
                type="text"
                required
                placeholder="North Meadow Scale #2"
                value={regForm.device_name}
                onChange={(e) => setRegForm({ ...regForm, device_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-sage-300"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Apiary</label>
              <select
                required
                value={regForm.apiary_id}
                onChange={(e) => setRegForm({ ...regForm, apiary_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-sage-300 bg-white"
              >
                {apiaries.map((ap) => (
                  <option key={ap.id} value={ap.id}>{ap.name}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="py-2 px-4 rounded-xl bg-forest-900 text-cream-100 font-bold">
              Issue API Key
            </button>
          </form>
          {issuedKeyNotice && (
            <div className="p-2.5 rounded-xl bg-cream-100 border border-sage-300 font-mono text-[11px] text-forest-900">
              {issuedKeyNotice}
            </div>
          )}
        </div>
      )}

      {/* DEVICE SELECTOR PILLS */}
      {devices.length === 0 && !isLoading ? (
        <div className="bg-white rounded-3xl border border-sage-200 p-10 text-center space-y-2 text-xs text-sage-600">
          <Cpu className="w-8 h-8 text-sage-400 mx-auto" />
          <div className="font-serif text-base font-bold text-forest-900">No IoT Devices Registered Yet</div>
          <p>Register an ESP32 node or push sensor readings to <code>POST /api/iot/telemetry</code> to view telemetry curves.</p>
        </div>
      ) : (
      <div className="flex items-center space-x-3 overflow-x-auto pb-2">
        {devices.map((d) => (
          <button
            key={d.id}
            onClick={() => handleDeviceChange(d)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center space-x-2 border transition-all whitespace-nowrap cursor-pointer ${
              selectedDevice?.id === d.id
                ? 'bg-forest-900 text-cream-100 border-forest-900 shadow-md'
                : 'bg-white text-forest-900 border-sage-200 hover:bg-cream-100'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                d.is_hardware_connected ? 'bg-forest-400 animate-pulse' : 'bg-honey-400'
              }`}
            />
            <span className="font-mono">{d.device_serial}</span>
            <span className="text-[10px] opacity-80">({d.hive_code || 'Hive'})</span>
          </button>
        ))}
      </div>
      )}

      {/* HIVE TELEMETRY SUMMARY CARDS: Temp, Humidity, Status, Last Updated */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Hive Temperature */}
        <div className="bg-white p-5 rounded-3xl border border-sage-200 shadow-soft space-y-2">
          <div className="flex items-center justify-between text-xs text-sage-600 font-semibold uppercase">
            <span>Hive Temperature</span>
            <Thermometer className="w-4 h-4 text-honey-600" />
          </div>
          <div className="font-serif text-3xl font-bold text-forest-900">
            {latest?.temperature_c ?? '—'}&deg;C
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-sage-500">Brood Target: 34.5–35.5&deg;C</span>
            <span className="px-2 py-0.5 rounded bg-[#FDF9F0] text-[#936110] font-semibold">
              {isSimulated ? 'Simulated' : 'Sensor'}
            </span>
          </div>
        </div>

        {/* Hive Humidity */}
        <div className="bg-white p-5 rounded-3xl border border-sage-200 shadow-soft space-y-2">
          <div className="flex items-center justify-between text-xs text-sage-600 font-semibold uppercase">
            <span>Hive Humidity</span>
            <Droplets className="w-4 h-4 text-forest-700" />
          </div>
          <div className="font-serif text-3xl font-bold text-forest-900">
            {latest?.humidity_percent ?? '—'}%
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-sage-500">Healthy Range: 50–65%</span>
            <span className="px-2 py-0.5 rounded bg-[#FDF9F0] text-[#936110] font-semibold">
              {isSimulated ? 'Simulated' : 'Sensor'}
            </span>
          </div>
        </div>

        {/* Hive Status */}
        <div className="bg-white p-5 rounded-3xl border border-sage-200 shadow-soft space-y-2">
          <div className="flex items-center justify-between text-xs text-sage-600 font-semibold uppercase">
            <span>Hive Status</span>
            {hiveStatus === 'Alert' ? (
              <AlertTriangle className="w-4 h-4 text-red-500" />
            ) : (
              <Activity className="w-4 h-4 text-[#315D45]" />
            )}
          </div>
          <div className="font-serif text-2xl font-bold text-forest-900">
            {hiveStatus}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-sage-500">
              Hive: <b className="font-mono">{selectedDevice?.hive_code || 'N/A'}</b>
            </span>
            <span className="text-charcoal-700 font-semibold">
              Battery {latest?.battery_percent ?? selectedDevice?.battery_level_percent ?? 0}%
            </span>
          </div>
        </div>

        {/* Last Updated Time */}
        <div className="bg-white p-5 rounded-3xl border border-sage-200 shadow-soft space-y-2">
          <div className="flex items-center justify-between text-xs text-sage-600 font-semibold uppercase">
            <span>Last Updated Time</span>
            <Clock className="w-4 h-4 text-honey-600" />
          </div>
          <div className="font-mono text-sm font-bold text-forest-900 leading-snug pt-1">
            {formattedLastUpdated}
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1">
            <span className="text-sage-500">
              Weight: {latest?.weight_kg ?? '—'} kg
            </span>
            <span className="px-2 py-0.5 rounded bg-cream-100 text-forest-900 font-semibold">
              {isSimulated ? 'Demo Data' : 'Hardware'}
            </span>
          </div>
        </div>
      </div>

      {/* DEDICATED HISTORICAL TEMPERATURE & HUMIDITY CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Historical Temperature Chart */}
        <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif text-base font-bold text-forest-900">
                Historical Hive Temperature Chart (&deg;C)
              </h3>
              <p className="text-[11px] text-sage-600">
                {isSimulated ? 'Simulated brood temperature log (Demo)' : 'Hardware brood temperature history'}
              </p>
            </div>
            <Thermometer className="w-4 h-4 text-honey-600" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={telemetry?.readings || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEAD9" />
                <XAxis dataKey="timestamp" stroke="#7D9173" fontSize={10} />
                <YAxis domain={[30, 40]} stroke="#18241E" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18241E',
                    color: '#FAF9F6',
                    borderRadius: '10px',
                    border: 'none',
                    fontSize: '11px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="temperature_c"
                  stroke="#B67B17"
                  strokeWidth={2.5}
                  name="Temperature (°C)"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Historical Humidity Chart */}
        <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-serif text-base font-bold text-forest-900">
                Historical Hive Humidity Chart (%)
              </h3>
              <p className="text-[11px] text-sage-600">
                {isSimulated ? 'Simulated relative humidity log (Demo)' : 'Hardware humidity history'}
              </p>
            </div>
            <Droplets className="w-4 h-4 text-forest-700" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={telemetry?.readings || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFEAD9" />
                <XAxis dataKey="timestamp" stroke="#7D9173" fontSize={10} />
                <YAxis domain={[30, 85]} stroke="#315D45" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#18241E',
                    color: '#FAF9F6',
                    borderRadius: '10px',
                    border: 'none',
                    fontSize: '11px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="humidity_percent"
                  stroke="#315D45"
                  strokeWidth={2.5}
                  name="Humidity (%)"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Historical Hive Weight Chart */}
      <div className="bg-white p-6 rounded-3xl border border-sage-200 shadow-soft space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-base font-bold text-forest-900">
              Historical Hive Weight Curve (kg)
            </h3>
            <p className="text-[11px] text-sage-600">
              {isSimulated ? 'Simulated hive scale data (Demo)' : 'Live load-cell hive weight telemetry'}
            </p>
          </div>
          <Scale className="w-4 h-4 text-honey-600" />
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={telemetry?.readings || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1ede1" />
              <XAxis dataKey="timestamp" stroke="#A8B99A" fontSize={10} />
              <YAxis domain={['auto', 'auto']} stroke="#18241E" fontSize={10} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#18241E',
                  color: '#F8F5EC',
                  borderRadius: '8px',
                  border: 'none',
                  fontSize: '11px',
                }}
              />
              <Line
                type="monotone"
                dataKey="weight_kg"
                stroke="#18241E"
                strokeWidth={2.5}
                name="Weight (kg)"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Collapsible ESP32 Endpoint Details */}
      <details className="bg-white rounded-2xl p-5 border border-[#E5E3DC] text-xs">
        <summary className="font-semibold text-[#18241E] cursor-pointer flex items-center space-x-2">
          <Code className="w-4 h-4 text-[#B67B17]" />
          <span>ESP32 Hardware API Reference</span>
        </summary>
        <pre className="mt-3 p-4 bg-[#18241E] rounded-xl font-mono text-[11px] text-[#F3E2BA] overflow-x-auto leading-relaxed">
{`POST /api/iot/telemetry
{
  "api_key": "<device-api-key>",
  "device_serial": "${selectedDevice?.device_serial || 'ESP32-HIVE-001'}",
  "temperature_c": 35.1,
  "humidity_percent": 57.8,
  "weight_kg": 46.40,
  "battery_percent": 94.5
}`}
        </pre>
      </details>
    </div>
  );
};
