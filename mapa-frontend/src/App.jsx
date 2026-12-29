import { Suspense } from "react";
import lazy from "./lib/lazyConReintento"; // lazy() que reintenta si falla la descarga (ver el archivo)
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import RutaProtegida from "./components/RutaProtegida";
const LandingPage = lazy(() => import("./pages/LandingPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const PanelPage = lazy(() => import("./pages/PanelPage"));
const GeneradorMapasPage = lazy(() => import("./pages/GeneradorMapasPage"));
const HistoricoPage = lazy(() => import("./pages/HistoricoPage"));
const ConfiguracionPage = lazy(() => import("./pages/ConfiguracionPage"));
const EnsamblePage = lazy(() => import("./pages/EnsamblePage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const RiesgoIncendiosPage = lazy(() => import("./pages/RiesgoIncendiosPage"));
const AlertasIncendiosPage = lazy(() => import("./pages/AlertasIncendiosPage"));
const EmbedPage = lazy(() => import("./pages/EmbedPage"));
const EmbedAlertasPage = lazy(() => import("./pages/EmbedAlertasPage"));
const EmbedRiesgoPage = lazy(() => import("./pages/EmbedRiesgoPage"));
const AlertasMeteorologicasPage = lazy(() => import("./pages/AlertasMeteorologicasPage"));
const EmbedAlertasMeteorologicasPage = lazy(() => import("./pages/EmbedAlertasMeteorologicasPage"));
const TemperaturasExtremasPage = lazy(() => import("./pages/TemperaturasExtremasPage"));
const EmbedTemperaturasExtremasPage = lazy(() => import("./pages/EmbedTemperaturasExtremasPage"));
const AvisosCortoPlazoPage = lazy(() => import("./pages/AvisosCortoPlazoPage"));
const AvisoEspecialPage = lazy(() => import("./pages/AvisoEspecialPage"));
const EmbedAvisosCortoPlazoPage = lazy(() => import("./pages/EmbedAvisosCortoPlazoPage"));
const EmbedHistoricoPage = lazy(() => import("./pages/EmbedHistoricoPage"));
const TablaPrecipitacionesPage = lazy(() => import("./pages/TablaPrecipitacionesPage"));
const InformeMensualPage = lazy(() => import("./pages/InformeMensualPage"));
const HistorialInformesPage = lazy(() => import("./pages/HistorialInformesPage"));
const BandejaCorreoPage = lazy(() => import("./pages/BandejaCorreoPage"));
const EmbedPrecipitacionesMapaPage = lazy(() => import("./pages/EmbedPrecipitacionesMapaPage"));
const EmbedPrecipitacionesPage = lazy(() => import("./pages/EmbedPrecipitacionesPage"));
const InundacionesPage = lazy(() => import("./pages/InundacionesPage"));
const PronosticoExtendidoPage = lazy(() => import("./pages/PronosticoExtendidoPage"));
const EmbedPronosticoExtendidoPage = lazy(() => import("./pages/EmbedPronosticoExtendidoPage"));
const TvExtendidoPage = lazy(() => import("./pages/TvExtendidoPage"));
const UsuariosPage = lazy(() => import("./pages/UsuariosPage"));
const CuencasPage = lazy(() => import("./pages/CuencasPage"));
const EmbedCuencasMapaPage = lazy(() => import("./pages/EmbedCuencasMapaPage"));
const EmbedCuencasTarjetasPage = lazy(() => import("./pages/EmbedCuencasTarjetasPage"));
const EmbedArroyosMapaPage = lazy(() => import("./pages/EmbedArroyosMapaPage"));
const EmbedArroyosTarjetasPage = lazy(() => import("./pages/EmbedArroyosTarjetasPage"));
const TvPage = lazy(() => import("./pages/TvPage"));
const DemostracionPage = lazy(() => import("./pages/DemostracionPage"));
const TransmisionPage = lazy(() => import("./pages/TransmisionPage"));
const PantallaTvPage = lazy(() => import("./pages/PantallaTvPage"));

const RecuperarPasswordPage = lazy(() => import("./pages/RecuperarPasswordPage"));

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <Suspense fallback={<p className="page-loading" role="status">Cargando pantalla…</p>}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/recuperar-contrasena" element={<RecuperarPasswordPage />} />

          <Route
            path="/panel"
            element={
              <RutaProtegida>
                <PanelPage />
              </RutaProtegida>
            }
          />
          <Route path="/panel/mapas" element={<RutaProtegida><GeneradorMapasPage /></RutaProtegida>} />
          <Route path="/panel/historico" element={<RutaProtegida><HistoricoPage /></RutaProtegida>} />
          <Route path="/panel/generador-pronosticos" element={<Navigate to="/panel" replace />} />
          <Route path="/panel/configuracion" element={<RutaProtegida soloSuperadmin><ConfiguracionPage /></RutaProtegida>} />
          <Route path="/panel/ensamble" element={<RutaProtegida modulo="ensamble"><EnsamblePage /></RutaProtegida>} />
          <Route path="/panel/informe-precipitaciones" element={<Navigate to="/panel/precipitaciones?informe=1" replace />} />
          <Route path="/panel/informe-mensual" element={<RutaProtegida modulo="informe-mensual"><InformeMensualPage /></RutaProtegida>} />
          <Route path="/panel/historial-informes" element={<RutaProtegida modulo="historial-informes"><HistorialInformesPage /></RutaProtegida>} />
          <Route path="/panel/bandeja-correo" element={<RutaProtegida modulo="bandeja-correo"><BandejaCorreoPage /></RutaProtegida>} />
          <Route path="/panel/precipitaciones" element={<RutaProtegida modulo="tabla-precipitaciones"><TablaPrecipitacionesPage /></RutaProtegida>} />
          <Route path="/panel/informes-diarios" element={<Navigate to="/panel/informe-precipitaciones" replace />} />
          <Route
            path="/panel/pronostico"
            element={
              <RutaProtegida>
                <AdminPage />
              </RutaProtegida>
            }
          />
          <Route
            path="/panel/riesgo-incendios"
            element={
              <RutaProtegida>
                <RiesgoIncendiosPage />
              </RutaProtegida>
            }
          />
          <Route
            path="/panel/alertas-incendios"
            element={
              <RutaProtegida modulo="focos-de-calor">
                <AlertasIncendiosPage />
              </RutaProtegida>
            }
          />
          <Route path="/panel/alertas-meteorologicas" element={<RutaProtegida><AlertasMeteorologicasPage /></RutaProtegida>} />
          <Route path="/panel/alertas-temperaturas-extremas" element={<RutaProtegida><TemperaturasExtremasPage /></RutaProtegida>} />
          <Route path="/panel/avisos-corto-plazo" element={<RutaProtegida><AvisosCortoPlazoPage /></RutaProtegida>} />
          <Route path="/panel/aviso-especial" element={<RutaProtegida><AvisoEspecialPage /></RutaProtegida>} />
          <Route path="/panel/inundaciones" element={<RutaProtegida modulo="inundaciones"><InundacionesPage /></RutaProtegida>} />
          <Route path="/panel/cuencas" element={<RutaProtegida modulo="cuencas"><CuencasPage /></RutaProtegida>} />
          <Route path="/panel/pronostico-3-dias" element={<RutaProtegida><PronosticoExtendidoPage /></RutaProtegida>} />
          <Route path="/panel/usuarios" element={<RutaProtegida soloSuperadmin><UsuariosPage /></RutaProtegida>} />
          <Route path="/panel/demostracion" element={<RutaProtegida soloSuperadmin><DemostracionPage /></RutaProtegida>} />
          <Route path="/panel/transmision" element={<RutaProtegida soloSuperadmin><TransmisionPage /></RutaProtegida>} />
          <Route path="/panel/pantalla-tv" element={<RutaProtegida soloSuperadmin><PantallaTvPage /></RutaProtegida>} />

          {/* Esta es la ruta que va en el src del <iframe> del ministerio — pública, sin login */}
          <Route path="/embed/alertas-incendios" element={<EmbedAlertasPage />} />
          <Route path="/embed" element={<EmbedPage />} />
          <Route path="/embed/riesgo-incendios" element={<EmbedRiesgoPage />} />
          <Route path="/embed/alertas-meteorologicas" element={<EmbedAlertasMeteorologicasPage />} />
          <Route path="/embed/alertas-temperaturas-extremas" element={<EmbedTemperaturasExtremasPage />} />
          <Route path="/embed/pronostico-3-dias" element={<EmbedPronosticoExtendidoPage />} />
          <Route path="/embed/avisos-corto-plazo" element={<EmbedAvisosCortoPlazoPage />} />
          <Route path="/embed/historico" element={<EmbedHistoricoPage />} />
          <Route path="/embed/precipitaciones-mapa" element={<EmbedPrecipitacionesMapaPage />} />
          <Route path="/embed/precipitaciones" element={<EmbedPrecipitacionesPage />} />
          <Route path="/embed/cuencas-mapa" element={<EmbedCuencasMapaPage />} />
          <Route path="/embed/cuencas-tarjetas" element={<EmbedCuencasTarjetasPage />} />
          <Route path="/embed/arroyos-mapa" element={<EmbedArroyosMapaPage />} />
          <Route path="/embed/arroyos-tarjetas" element={<EmbedArroyosTarjetasPage />} />
          {/* Pantalla para transmitir por YouTube (OBS → fuente de navegador 1920×1080). Pública. */}
          <Route path="/tv" element={<TvPage />} />
          <Route path="/tv/extendido" element={<TvExtendidoPage />} />

          <Route path="*" element={<Navigate to="/panel" replace />} />
        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
