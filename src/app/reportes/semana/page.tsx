import { ReporteClientes, metadataReporte } from "../ReporteClientes";
export const generateMetadata = () => metadataReporte("semana");
export default function Pagina({ searchParams }: { searchParams: Promise<{ ref?: string }> }) { return <ReporteClientes modo="semana" searchParams={searchParams} />; }
