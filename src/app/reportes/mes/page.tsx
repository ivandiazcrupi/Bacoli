import { ReporteClientes, metadataReporte } from "../ReporteClientes";
export const generateMetadata = () => metadataReporte("mes");
export default function Pagina({ searchParams }: { searchParams: Promise<{ ref?: string }> }) { return <ReporteClientes modo="mes" searchParams={searchParams} />; }
