'use client';

import * as XLSX from 'xlsx';
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle,
  AlertCircle,
  Check,
  FileText,
  Trash2,
} from 'lucide-react';

interface SmartCardBox {
  id: string;
  numero_caja: string;
  marca: string;
  modelo: string;
  cantidad_objetivo: number;
  requiere_validacion: boolean;
  estado: string;
  usuario_registro: string;
  lote?: string;
  material?: string;
  valorado?: boolean;
}

interface SmartCardItem {
  id: string;
  caja_id: string;
  serie_principal: string;
  material_sap?: string;
  estado: string;
  usuario: string;
  scanned_at: string;
}

interface BaseItem {
  serie: string;
  material: string;
  lote?: string;
  valorado?: boolean;
}

import { saveBaseToIDB, loadBaseFromIDB, clearBaseFromIDB } from '@/utils/idb-smartcard';

export default function SmartCardBoxPage() {
  const router = useRouter();
  
  // Catálogos
  const [modelosDisponibles, setModelosDisponibles] = useState<string[]>([]);
  const [modelosLoading, setModelosLoading] = useState(true);

  // Estados de Creación de Caja
  const [modeloSeleccionado, setModeloSeleccionado] = useState('');
  const [cantidadObjetivo, setCantidadObjetivo] = useState<number | ''>(50);
  const [requiereValidacion, setRequiereValidacion] = useState(false);
  const [lote, setLote] = useState('');
  const [material, setMaterial] = useState('');
  const [valorado, setValorado] = useState(false);
  const [lotesDisponibles, setLotesDisponibles] = useState<string[]>([]);
  const [materialesDisponibles, setMaterialesDisponibles] = useState<string[]>([]);
  
  const [archivoBase, setArchivoBase] = useState<File | null>(null);
  const [baseFileName, setBaseFileName] = useState('');
  const [baseCargada, setBaseCargada] = useState<BaseItem[]>([]);
  const [isCargandoArchivo, setIsCargandoArchivo] = useState(false);
  
  // Estado de Caja Activa
  const [cajaActiva, setCajaActiva] = useState<SmartCardBox | null>(null);
  const [cajaLoading, setCajaLoading] = useState(false);
  const [itemsEscaneados, setItemsEscaneados] = useState<SmartCardItem[]>([]);

  // Escáner
  const serieInputRef = useRef<HTMLInputElement>(null);
  const [serieInput, setSerieInput] = useState('');
  const [scanMessage, setScanMessage] = useState({ text: '', type: '' });
  const [isScanning, setIsScanning] = useState(false);
  
  // Etiqueta Master
  const [showMasterLabel, setShowMasterLabel] = useState(false);

  useEffect(() => {
    fetchModelos();
    checkSavedBase();
  }, []);

  const checkSavedBase = async () => {
    try {
      const saved = await loadBaseFromIDB();
      if (saved && saved.length > 0) {
        setBaseCargada(saved);
        autoFillBoxFields(saved);
        const savedFileName = localStorage.getItem('smartcardFileName');
        if (savedFileName) {
          setBaseFileName(savedFileName);
        }
      }
    } catch (err) {
      console.error('Error loading saved base', err);
    }
  };

  const autoFillBoxFields = (data: BaseItem[]) => {
    if (!data || data.length === 0) return;
    
    const lotes = new Set<string>();
    const materiales = new Set<string>();
    let firstValorado: boolean | undefined = undefined;

    data.forEach(item => {
      if (item.lote) lotes.add(item.lote);
      if (item.material) materiales.add(item.material);
      if (firstValorado === undefined && item.valorado !== undefined) {
        firstValorado = item.valorado;
      }
    });

    const uniqueLotes = Array.from(lotes);
    const uniqueMateriales = Array.from(materiales);

    setLotesDisponibles(uniqueLotes);
    setMaterialesDisponibles(uniqueMateriales);

    if (uniqueLotes.length > 0 && !lote) {
      setLote(uniqueLotes[0]);
      // Trigger the filter for the first lote if auto-selected
      handleLoteChange(uniqueLotes[0], data);
    } else {
      if (uniqueMateriales.length > 0 && !material) setMaterial(uniqueMateriales[0]);
      if (firstValorado !== undefined && !valorado) setValorado(firstValorado);
    }
  };

  const handleLoteChange = (newLote: string, dataToUse?: BaseItem[]) => {
    setLote(newLote);
    const data = dataToUse || baseCargada;
    if (data.length === 0) return;

    const filtered = newLote ? data.filter(item => item.lote === newLote) : data;
    
    const materiales = new Set<string>();
    filtered.forEach(item => {
      if (item.material) materiales.add(item.material);
    });
    
    const uniqueMateriales = Array.from(materiales);
    setMaterialesDisponibles(uniqueMateriales);

    setMaterial(prev => {
      if (prev && !uniqueMateriales.includes(prev)) {
        return uniqueMateriales.length > 0 ? uniqueMateriales[0] : '';
      } else if (!prev && uniqueMateriales.length > 0) {
        return uniqueMateriales[0];
      }
      return prev;
    });

    if (filtered.length > 0 && filtered[0].valorado !== undefined) {
      setValorado(filtered[0].valorado);
    }
  };

  const handleLimpiarBase = async () => {
    await clearBaseFromIDB();
    setBaseCargada([]);
    setArchivoBase(null);
    setBaseFileName('');
    localStorage.removeItem('smartcardFileName');
  };

  const fetchModelos = async () => {
    try {
      const res = await fetch('/api/smartcard?action=models');
      const data = await res.json();
      if (data.ok) {
        setModelosDisponibles(data.data);
        if (data.data.length > 0) setModeloSeleccionado(data.data[0]);
      }
    } catch (err) {
      console.error('Error fetching models', err);
    } finally {
      setModelosLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivoBase(file);
    setBaseFileName(file.name);
    localStorage.setItem('smartcardFileName', file.name);
    setIsCargandoArchivo(true);
    setScanMessage({ text: 'Leyendo y procesando archivo en segundo plano. Por favor espere...', type: 'info' });
    setBaseCargada([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const buffer = evt.target?.result as ArrayBuffer;
      if (!buffer) {
        setScanMessage({ text: 'Error al leer el archivo.', type: 'error' });
        setIsCargandoArchivo(false);
        return;
      }

      // Inline Web Worker para procesar XLSX sin bloquear la UI
      const workerCode = `
        importScripts('https://cdn.sheetjs.com/xlsx-0.18.5/package/dist/xlsx.full.min.js');
        
        self.onmessage = function(e) {
          try {
            const buffer = e.data;
            const wb = XLSX.read(buffer, { type: 'array', cellDates: false, cellStyles: false });
            const wsname = wb.SheetNames[0];
            const ws = wb.Sheets[wsname];
            const data = XLSX.utils.sheet_to_json(ws);
            
            const parsedBase = [];
            for (let i = 0; i < data.length; i++) {
              const row = data[i];
              let serie = '';
              let material = '';
              let lote = '';
              let valStr = '';

              const keys = Object.keys(row);
              for (const key of keys) {
                const k = key.trim().toLowerCase();
                const val = String(row[key]).trim();

                if (k.includes('serie')) {
                  if (!serie) serie = val;
                } else if (k === 'material') {
                  if (!material) material = val;
                } else if (k === 'lote' || k.includes('lote') || k === 'batch') {
                  if (val && !lote) lote = val;
                } else if (k === 'valorado') {
                  valStr = val.toLowerCase();
                }
              }

              if (lote.toLowerCase().includes('novalorado') || lote.toLowerCase().includes('no valorado')) {
                valStr = 'no';
              } else if (lote.toLowerCase() === 'valorado' || lote.toLowerCase() === 'sí' || lote.toLowerCase() === 'si') {
                valStr = 'si';
              }

              const valorado = valStr === 'si' || valStr === 'sí' || valStr === 'true' || valStr === '1' || valStr === 'yes' || valStr === 'x' || valStr === 'v';

              if (serie) {
                parsedBase.push({ serie, material, lote, valorado });
              }
            }
            
            self.postMessage({ success: true, data: parsedBase });
          } catch (err) {
            self.postMessage({ success: false, error: err.message });
          }
        };
      `;
      
      try {
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        const workerUrl = URL.createObjectURL(blob);
        const worker = new Worker(workerUrl);
        
        worker.onmessage = async (e) => {
          if (e.data.success) {
            setBaseCargada(e.data.data);
            if (e.data.data.length > 0) {
              autoFillBoxFields(e.data.data);
            }
            await saveBaseToIDB(e.data.data);
            setScanMessage({ text: `Archivo "${file.name}" procesado y guardado: ${e.data.data.length} series cargadas.`, type: 'success' });
          } else {
            console.error('Worker error:', e.data.error);
            setScanMessage({ text: 'Error al procesar el Excel. Verifique el formato.', type: 'error' });
          }
          setIsCargandoArchivo(false);
          worker.terminate();
          URL.revokeObjectURL(workerUrl);
        };
        
        worker.onerror = (err) => {
          console.error('Worker fatal error:', err);
          setScanMessage({ text: 'Error inesperado procesando el archivo.', type: 'error' });
          setIsCargandoArchivo(false);
          worker.terminate();
          URL.revokeObjectURL(workerUrl);
        };
        
        // Transfer buffer ownership to worker for zero-copy performance
        worker.postMessage(buffer, [buffer]);
      } catch (err) {
        console.error('Error creating worker:', err);
        setScanMessage({ text: 'Tu navegador no soporta el procesamiento en segundo plano.', type: 'error' });
        setIsCargandoArchivo(false);
      }
    };
    reader.onerror = () => {
      setScanMessage({ text: 'Error al leer el archivo en el navegador.', type: 'error' });
      setIsCargandoArchivo(false);
    };
    
    reader.readAsArrayBuffer(file);
  };

  const handleCrearCaja = async () => {
    if (!modeloSeleccionado) {
      setScanMessage({ text: 'Seleccione un modelo.', type: 'error' });
      return;
    }
    if (!cantidadObjetivo || Number(cantidadObjetivo) <= 0) {
      setScanMessage({ text: 'Ingrese una cantidad objetivo válida.', type: 'error' });
      return;
    }
    if (requiereValidacion && baseCargada.length === 0) {
      setScanMessage({ text: 'Debe cargar un archivo base para validar.', type: 'error' });
      return;
    }

    setCajaLoading(true);
    setScanMessage({ text: '', type: '' });

    try {
      const payload = {
        marca: 'ZTE',
        modelo: modeloSeleccionado,
        cantidadObjetivo: Number(cantidadObjetivo),
        requiereValidacion,
        lote: lote.trim() || undefined,
        material: material.trim() || undefined,
        valorado,
        usuarioRegistro: 'Usuario Web', // Reemplazar con Auth Real
      };

      const res = await fetch('/api/smartcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'createBox', payload }),
      });
      const data = await res.json();
      
      if (data.ok) {
        setCajaActiva(data.data);
        setScanMessage({ text: `Caja ${data.data.numero_caja} creada exitosamente.`, type: 'success' });
        setTimeout(() => serieInputRef.current?.focus(), 100);
      } else {
        setScanMessage({ text: data.error || 'Error creando caja', type: 'error' });
      }
    } catch (err: any) {
      setScanMessage({ text: err.message, type: 'error' });
    } finally {
      setCajaLoading(false);
    }
  };

  const handleScanItem = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    if (!serieInput.trim() || !cajaActiva) return;

    const serie = serieInput.trim();
    setSerieInput('');
    setIsScanning(true);
    setScanMessage({ text: '', type: '' });

    try {
      if (itemsEscaneados.length >= cajaActiva.cantidad_objetivo) {
        throw new Error(`La caja ya ha alcanzado su cantidad objetivo de ${cajaActiva.cantidad_objetivo} equipos.`);
      }

      let materialSap = '';
      if (cajaActiva.requiere_validacion) {
        const enBase = baseCargada.find((x) => x.serie === serie);
        if (!enBase) {
          throw new Error(`La serie ${serie} NO se encuentra en la base cargada.`);
        }
        
        if (cajaActiva.material && enBase.material && enBase.material !== cajaActiva.material) {
          throw new Error(`Esta serie pertenece al material ${enBase.material}, pero la caja es exclusivamente para el material ${cajaActiva.material}.`);
        }
        if (cajaActiva.lote && enBase.lote && enBase.lote !== cajaActiva.lote) {
          throw new Error(`Esta serie pertenece al lote ${enBase.lote}, pero la caja es exclusivamente para el lote ${cajaActiva.lote}.`);
        }
        if (cajaActiva.valorado !== undefined && enBase.valorado !== undefined && cajaActiva.valorado !== enBase.valorado) {
          throw new Error(`Esta serie es ${enBase.valorado ? 'VALORADA' : 'NO VALORADA'}, pero la caja es para equipos ${cajaActiva.valorado ? 'VALORADOS' : 'NO VALORADOS'}.`);
        }

        materialSap = enBase.material;
      }

      const estadoItem = cajaActiva.requiere_validacion ? (baseFileName || 'Validada en Base') : 'No Validada contra Bases';

      const res = await fetch('/api/smartcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'addItem',
          payload: {
            cajaId: cajaActiva.id,
            seriePrincipal: serie,
            materialSap,
            usuario: 'Usuario Web',
            estado: estadoItem
          }
        }),
      });
      const data = await res.json();

      if (data.ok) {
        setScanMessage({ text: `Serie ${serie} registrada correctamente.`, type: 'success' });
        const newItems = [data.data, ...itemsEscaneados];
        setItemsEscaneados(newItems);

        // Auto-completar caja
        if (newItems.length >= cajaActiva.cantidad_objetivo && cajaActiva.estado !== 'Cerrada') {
           await fetch('/api/smartcard', {
             method: 'POST',
             headers: { 'Content-Type': 'application/json' },
             body: JSON.stringify({
               action: 'updateBox',
               payload: { cajaId: cajaActiva.id, estado: 'Cerrada' }
             })
           });
           setCajaActiva({ ...cajaActiva, estado: 'Cerrada' });
        }
      } else {
        throw new Error(data.error || 'Error al registrar serie.');
      }
    } catch (err: any) {
      setScanMessage({ text: err.message, type: 'error' });
    } finally {
      setIsScanning(false);
      setTimeout(() => serieInputRef.current?.focus(), 100);
    }
  };

  const handleEliminarItem = async (itemId: string) => {
    if (!confirm('¿Seguro que desea eliminar esta serie de la caja?')) return;
    try {
      const res = await fetch(`/api/smartcard?id=${itemId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.ok) {
        setItemsEscaneados(itemsEscaneados.filter(i => i.id !== itemId));
        setScanMessage({ text: 'Serie eliminada.', type: 'success' });
      } else {
        setScanMessage({ text: data.error || 'Error al eliminar.', type: 'error' });
      }
    } catch (err: any) {
      setScanMessage({ text: err.message, type: 'error' });
    }
  };

  const progressPct = cajaActiva ? Math.min(100, Math.round((itemsEscaneados.length / cajaActiva.cantidad_objetivo) * 100)) : 0;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-4">
          <Link href="/dashboard" className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-500">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
              Cajas SMART CARD
              <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-semibold uppercase">NUEVO</span>
            </h1>
            <p className="text-sm text-slate-500 font-medium">Módulo independiente de cajas</p>
          </div>
        </div>
        <div className="flex gap-3">
          <Link href="/dashboard/smartcard/report" className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-sm">
            <FileText className="w-4 h-4" />
            Ver Reporte General
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 flex flex-col gap-6">
        
        {scanMessage.text && (
          <div className={`p-4 rounded-xl flex items-center gap-3 shadow-sm border ${scanMessage.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : scanMessage.type === 'info' ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
            {scanMessage.type === 'error' ? <AlertCircle className="w-5 h-5 shrink-0" /> : scanMessage.type === 'info' ? <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin shrink-0"></div> : <CheckCircle className="w-5 h-5 shrink-0" />}
            <p className="text-sm font-medium">{scanMessage.text}</p>
          </div>
        )}

        {!cajaActiva ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 max-w-xl mx-auto w-full">
            <div className="mb-6">
              <h2 className="text-lg font-bold text-slate-800">Iniciar Nueva Caja (Smart Card)</h2>
              <p className="text-sm text-slate-500 mt-1">Configura los detalles para comenzar a escanear.</p>
            </div>

            <div className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Modelo a Despachar</label>
                <select 
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-4 py-3 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
                  value={modeloSeleccionado}
                  onChange={(e) => setModeloSeleccionado(e.target.value)}
                  disabled={modelosLoading}
                >
                  {modelosLoading ? <option>Cargando modelos...</option> : null}
                  {modelosDisponibles.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Cantidad de Equipos</label>
                <input 
                  type="number" 
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-4 py-3 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
                  value={cantidadObjetivo}
                  onChange={(e) => setCantidadObjetivo(Number(e.target.value))}
                  min="1"
                />
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-3 cursor-pointer p-4 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors">
                  <div className="relative flex items-center justify-center">
                    <input 
                      type="checkbox" 
                      className="peer sr-only"
                      checked={requiereValidacion}
                      onChange={(e) => setRequiereValidacion(e.target.checked)}
                    />
                    <div className="w-5 h-5 border-2 border-slate-300 rounded peer-checked:bg-blue-600 peer-checked:border-blue-600 transition-colors"></div>
                    <Check className="w-3.5 h-3.5 text-white absolute pointer-events-none opacity-0 peer-checked:opacity-100 transition-opacity" strokeWidth={3} />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-slate-700 block">Validar contra archivo base</span>
                    <span className="text-xs text-slate-500">Solo permitirá series que existan en el Excel guardado.</span>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Lote (Opcional)</label>
                  {lotesDisponibles.length > 0 ? (
                    <select 
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-4 py-3 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
                      value={lote}
                      onChange={(e) => handleLoteChange(e.target.value)}
                    >
                      <option value="">-- Seleccionar Lote --</option>
                      {lotesDisponibles.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  ) : (
                    <input 
                      type="text" 
                      placeholder="Ej. LOTE-001"
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-4 py-3 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
                      value={lote}
                      onChange={(e) => handleLoteChange(e.target.value)}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Material (Opcional)</label>
                  {materialesDisponibles.length > 0 ? (
                    <select 
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-4 py-3 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
                      value={material}
                      onChange={(e) => setMaterial(e.target.value)}
                    >
                      <option value="">-- Seleccionar Material --</option>
                      {materialesDisponibles.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : (
                    <input 
                      type="text" 
                      placeholder="Ej. 1005749"
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-4 py-3 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
                      value={material}
                      onChange={(e) => setMaterial(e.target.value)}
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="flex items-center gap-3 cursor-pointer p-4 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors">
                  <div className="relative flex items-center justify-center">
                    <input 
                      type="checkbox" 
                      className="peer sr-only"
                      checked={valorado}
                      onChange={(e) => setValorado(e.target.checked)}
                    />
                    <div className="w-5 h-5 border-2 border-slate-300 rounded peer-checked:bg-indigo-600 peer-checked:border-indigo-600 transition-colors"></div>
                    <Check className="w-3.5 h-3.5 text-white absolute pointer-events-none opacity-0 peer-checked:opacity-100 transition-opacity" strokeWidth={3} />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-slate-700 block">Es material valorado</span>
                    <span className="text-xs text-slate-500">Marcar si los equipos dentro de la caja son valorados.</span>
                  </div>
                </label>
              </div>

              {requiereValidacion && (
                <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 border-dashed">
                  {baseCargada.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5 bg-emerald-100/50 p-2 rounded-lg border border-emerald-200">
                        <CheckCircle className="w-4 h-4 shrink-0" />
                        Archivo "{baseFileName || 'Base'}" cargado: {baseCargada.length} series disponibles.
                      </p>
                      <button 
                        onClick={handleLimpiarBase}
                        className="text-xs text-red-600 font-bold hover:underline self-start px-2 py-1"
                      >
                        Reemplazar archivo base
                      </button>
                    </div>
                  ) : (
                    <>
                      <label className="block text-xs font-bold text-blue-800 uppercase tracking-wider mb-2">Subir Archivo Base (Excel/CSV)</label>
                      <input 
                        type="file" 
                        accept=".xlsx,.xls,.csv"
                        onChange={handleFileUpload}
                        disabled={isCargandoArchivo}
                        className="block w-full text-sm text-slate-500
                          file:mr-4 file:py-2 file:px-4
                          file:rounded-full file:border-0
                          file:text-sm file:font-semibold
                          file:bg-blue-50 file:text-blue-700
                          hover:file:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      {isCargandoArchivo && (
                        <p className="text-xs font-medium text-blue-600 mt-3 flex items-center gap-1.5">
                          Procesando archivo, por favor espere...
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              <button 
                onClick={handleCrearCaja}
                disabled={cajaLoading || isCargandoArchivo || (requiereValidacion && baseCargada.length === 0)}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 px-4 rounded-xl shadow-md disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98] mt-4"
              >
                {cajaLoading ? 'Creando Caja...' : isCargandoArchivo ? 'Cargando archivo base...' : 'Crear Caja y Comenzar'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row gap-6 items-start">
            
            <div className="w-full lg:w-[400px] shrink-0 flex flex-col gap-6 sticky top-[100px]">
              
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h2 className="text-xl font-black text-slate-800">{cajaActiva.numero_caja}</h2>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">{cajaActiva.estado}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-500">SMARTCARD - {cajaActiva.modelo}</p>
                  </div>
                </div>

                {cajaActiva.requiere_validacion && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold mb-4">
                    <CheckCircle className="w-3.5 h-3.5" />
                    Validación Activa
                  </div>
                )}

                <div className="mt-2 border-t border-slate-100 pt-5">
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">Escáner de Series</label>
                  <input
                    ref={serieInputRef}
                    type="text"
                    placeholder="Escanear Serie (Enter)..."
                    value={serieInput}
                    onChange={(e) => setSerieInput(e.target.value)}
                    onKeyDown={handleScanItem}
                    disabled={isScanning || itemsEscaneados.length >= cajaActiva.cantidad_objetivo}
                    className="w-full bg-white border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 rounded-xl px-4 py-3 text-lg font-mono text-slate-800 placeholder-slate-400 transition-all shadow-sm disabled:bg-slate-50 disabled:cursor-not-allowed"
                    autoFocus
                  />
                  <p className="text-xs text-slate-400 font-medium mt-2 text-right">Max: 12 digitos recomendados</p>
                </div>
              </div>

              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                <div className="flex items-end justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-600 uppercase tracking-wider">Progreso de la Caja</h3>
                  </div>
                  <div className="text-right">
                    <span className="text-3xl font-black text-slate-800 tracking-tight">{itemsEscaneados.length}</span>
                    <span className="text-sm font-bold text-slate-400 ml-1">/ {cajaActiva.cantidad_objetivo}</span>
                  </div>
                </div>
                
                <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
                  <div 
                    className="h-full bg-slate-800 rounded-full transition-all duration-500 ease-out relative overflow-hidden" 
                    style={{ width: `${progressPct}%` }}
                  >
                    <div className="absolute inset-0 bg-white/20 w-full animate-[shimmer_2s_infinite]" style={{ backgroundImage: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)' }}></div>
                  </div>
                </div>
                
                {itemsEscaneados.length >= cajaActiva.cantidad_objetivo && (
                  <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col items-center justify-center gap-2 text-emerald-700 font-bold">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5" />
                      Caja Completada
                    </div>
                    <button 
                      onClick={() => setShowMasterLabel(true)}
                      className="w-full mt-2 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg transition-colors text-sm shadow-sm"
                    >
                      Ver Etiqueta Master
                    </button>
                  </div>
                )}
                
                {/* Botón flotante opcional para ver etiqueta en cualquier momento */}
                {itemsEscaneados.length > 0 && itemsEscaneados.length < cajaActiva.cantidad_objetivo && (
                  <button 
                    onClick={() => setShowMasterLabel(true)}
                    className="w-full mt-4 border border-slate-300 hover:bg-slate-50 text-slate-600 font-bold py-2 rounded-xl transition-colors text-sm"
                  >
                    Imprimir Etiqueta (Parcial)
                  </button>
                )}
              </div>

            </div>

            <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <h3 className="font-bold text-slate-800">Contenido de la Caja</h3>
                <span className="text-xs font-semibold bg-white border border-slate-200 px-2.5 py-1 rounded-md text-slate-600 shadow-sm">
                  {itemsEscaneados.length} items
                </span>
              </div>
              
              <div className="overflow-x-auto min-h-[400px]">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 uppercase bg-slate-50 border-b border-slate-200 font-bold tracking-wider">
                    <tr>
                      <th className="px-6 py-4">#</th>
                      <th className="px-6 py-4">Estado</th>
                      <th className="px-6 py-4">Serie Principal</th>
                      <th className="px-6 py-4">Material SAP</th>
                      <th className="px-6 py-4">Lote</th>
                      <th className="px-6 py-4">Usuario</th>
                      <th className="px-6 py-4 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {itemsEscaneados.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-12 text-center text-slate-400 font-medium">
                          No hay series escaneadas en esta caja aún.
                        </td>
                      </tr>
                    ) : (
                      itemsEscaneados.map((item, idx) => (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors group">
                          <td className="px-6 py-4 font-semibold text-slate-400">
                            {itemsEscaneados.length - idx}
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border max-w-[120px] truncate ${item.estado === 'No Validada contra Bases' ? 'bg-amber-50 text-amber-700 border-amber-100' : 'bg-emerald-50 text-emerald-700 border-emerald-100'}`} title={item.estado}>
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.estado === 'No Validada contra Bases' ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
                              {item.estado}
                            </span>
                          </td>
                          <td className="px-6 py-4 font-mono font-bold text-slate-700">
                            {item.serie_principal}
                          </td>
                          <td className="px-6 py-4 text-slate-500 font-medium">
                            {item.material_sap || '-'}
                          </td>
                          <td className="px-6 py-4 text-slate-500 font-medium">
                            {cajaActiva.lote || '-'}
                          </td>
                          <td className="px-6 py-4 text-slate-500">
                            {item.usuario}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button 
                              onClick={() => handleEliminarItem(item.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                              title="Eliminar serie"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}
      </main>

      {/* Modal de Etiqueta Master */}
      {showMasterLabel && cajaActiva && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm print:bg-white print:p-0 print:block">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full overflow-hidden print:shadow-none print:w-full print:max-w-none print:rounded-none">
            
            {/* Header / Solo en pantalla */}
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50 print:hidden">
              <h3 className="font-bold text-slate-800">Etiqueta Master</h3>
              <div className="flex gap-2">
                <button 
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-lg transition-colors"
                >
                  Imprimir
                </button>
                <button 
                  onClick={() => setShowMasterLabel(false)}
                  className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-bold rounded-lg transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </div>

            {/* Etiqueta Master - Área Imprimible */}
            <div className="p-8 print:p-0 bg-white" id="printable-master-label">
              <div className="border-4 border-black p-6 w-full text-black font-sans">
                
                {/* Header de la etiqueta */}
                <div className="flex justify-between items-start mb-6 border-b-2 border-black pb-4">
                  <div>
                    <h1 className="text-3xl font-black uppercase tracking-tighter">SMART CARD</h1>
                    <p className="text-sm font-bold text-gray-600">MOD: {cajaActiva.modelo}</p>
                  </div>
                  <div className="text-right">
                    <h2 className="text-4xl font-black">{itemsEscaneados.length} <span className="text-xl">UND</span></h2>
                  </div>
                </div>

                {/* Código de Barras (Usando API gratuita temporal) */}
                <div className="flex justify-center mb-8">
                  <img 
                    src={`https://barcode.orcascan.com/?type=code128&data=${encodeURIComponent(cajaActiva.numero_caja)}`} 
                    alt="Barcode" 
                    className="h-24 object-contain max-w-full"
                  />
                </div>

                {/* Detalles */}
                <div className="grid grid-cols-2 gap-y-4 gap-x-8 text-sm font-bold border-t-2 border-black pt-4">
                  <div>
                    <span className="block text-xs uppercase text-gray-500 font-semibold mb-1">Caja ID</span>
                    <span className="text-lg">{cajaActiva.numero_caja}</span>
                  </div>
                  <div>
                    <span className="block text-xs uppercase text-gray-500 font-semibold mb-1">Material</span>
                    <span className="text-lg">{cajaActiva.material || '-'}</span>
                  </div>
                  <div>
                    <span className="block text-xs uppercase text-gray-500 font-semibold mb-1">Lote</span>
                    <span className="text-lg">{cajaActiva.lote || '-'}</span>
                  </div>
                  <div>
                    <span className="block text-xs uppercase text-gray-500 font-semibold mb-1">Estado</span>
                    <span className="text-lg">{cajaActiva.valorado ? 'VALORADO' : 'NO VALORADO'}</span>
                  </div>
                  <div>
                    <span className="block text-xs uppercase text-gray-500 font-semibold mb-1">Fecha</span>
                    <span className="text-lg">{new Date(cajaActiva.createdAt || Date.now()).toLocaleDateString()}</span>
                  </div>
                </div>
                
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Estilos para impresión */}
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-master-label, #printable-master-label * {
            visibility: visible;
          }
          #printable-master-label {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}} />

    </div>
  );
}
