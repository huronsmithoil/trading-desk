import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  FileText,
  Image as ImageIcon,
  Shield,
  Upload,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { extractApiError } from "../../services/httpClient";
import { submitKycExpress } from "../../services/marketApi";
import { useLanguage } from "../../context/LanguageContext";

type DocumentKind = "dni" | "passport" | "license";

interface UploadedDoc {
  filename: string;
  sizeKb: number;
  previewUrl: string;
  base64: string;
}

interface KycExpressModalProps {
  open: boolean;
  onClose: () => void;
  defaultFullName?: string;
  currentStatus?: string;
  onSubmitted?: (newStatus: string) => void;
}

const DOC_OPTIONS: Array<{
  id: DocumentKind;
  titleEs: string;
  titleEn: string;
  subtitleEs: string;
  subtitleEn: string;
  sides: 1 | 2;
}> = [
  { id: "dni", titleEs: "Cédula / DNI", titleEn: "National ID / DNI", subtitleEs: "2 Imágenes (Ambas Caras)", subtitleEn: "2 Images (Both Sides)", sides: 2 },
  { id: "passport", titleEs: "Pasaporte", titleEn: "Passport", subtitleEs: "1 Imagen (Página Principal)", subtitleEn: "1 Image (Main Page)", sides: 1 },
  { id: "license", titleEs: "Licencia", titleEn: "Driver License", subtitleEs: "2 Imágenes (Ambas Caras)", subtitleEn: "2 Images (Both Sides)", sides: 2 },
];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

function readFileAsBase64(file: File, isEn: boolean): Promise<UploadedDoc> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_MIME.has(file.type)) {
      reject(new Error(isEn ? "Invalid format. Use JPG, PNG, WEBP, or PDF." : "Formato inválido. Usa JPG, PNG, WEBP o PDF."));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      reject(new Error(isEn ? "File exceeds the 5 MB limit." : "El archivo excede el máximo permitido de 5 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      resolve({
        filename: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        previewUrl: file.type.startsWith("image/") ? dataUrl : "",
        base64: dataUrl,
      });
    };
    reader.onerror = () => reject(new Error(isEn ? "Could not read the selected file." : "No se pudo leer el archivo seleccionado."));
    reader.readAsDataURL(file);
  });
}

const KycExpressModal: React.FC<KycExpressModalProps> = ({
  open,
  onClose,
  defaultFullName = "",
  currentStatus = "UNVERIFIED",
  onSubmitted,
}) => {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const [docType, setDocType] = useState<DocumentKind>("dni");
  const [frontDoc, setFrontDoc] = useState<UploadedDoc | null>(null);
  const [backDoc, setBackDoc] = useState<UploadedDoc | null>(null);
  const [docNumber, setDocNumber] = useState("");
  const [fullName, setFullName] = useState(defaultFullName);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      if (defaultFullName && !fullName) {
        setFullName(defaultFullName);
      }
    }
  }, [open, defaultFullName, fullName]);

  const activeDocOption = DOC_OPTIONS.find((d) => d.id === docType) || DOC_OPTIONS[0];
  const needsTwoSides = activeDocOption.sides === 2;
  const readyCount = (frontDoc ? 1 : 0) + (needsTwoSides && backDoc ? 1 : 0);
  const isReadyToSubmit = Boolean(frontDoc) && (!needsTwoSides || Boolean(backDoc));

  const handleSelectFile = async (side: "front" | "back", file?: File) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const parsed = await readFileAsBase64(file, isEn);
      if (side === "front") setFrontDoc(parsed);
      else setBackDoc(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : isEn ? "Error loading document." : "Error cargando el documento.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!frontDoc || (needsTwoSides && !backDoc)) {
      setErrorMsg(
        needsTwoSides
          ? isEn
            ? "Attach both sides (Front and Back) to continue."
            : "Adjunta ambas caras (Anverso y Reverso) para continuar."
          : isEn
            ? "Attach your Passport image to continue."
            : "Adjunta la imagen de tu Pasaporte para continuar."
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await submitKycExpress({
        document_type: docType,
        document_number: docNumber.trim() || undefined,
        full_name: fullName.trim() || undefined,
        front_filename: frontDoc.filename,
        front_image_base64: frontDoc.base64,
        back_filename: needsTwoSides ? backDoc?.filename : undefined,
        back_image_base64: needsTwoSides ? backDoc?.base64 : undefined,
      });
      toast.success(isEn ? "KYC dossier submitted for verification." : "Expediente KYC enviado para verificación.");
      if (onSubmitted) onSubmitted(res.kyc_status);
      onClose();
    } catch (err) {
      setErrorMsg(extractApiError(err, isEn ? "Could not submit KYC verification." : "No se pudo enviar la verificación KYC."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => !submitting && onClose()}
          />

          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full max-w-[640px] rounded-2xl border border-[#232F46] bg-[#0D1321] text-white shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#1D283E]">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base sm:text-lg font-bold tracking-tight text-white">
                      {isEn ? "Identity Verification (KYC)" : "Verificación de Identidad (KYC)"}
                    </h3>
                    <span className="text-[10px] font-extrabold tracking-wider uppercase px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
                      {isEn ? "Express Process" : "Trámite Express"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isEn
                      ? "Upload photos of your document (front and back) to enable operations on "
                      : "Sube las fotos de tu documento (anverso y reverso) para habilitar operaciones en "}
                    <span className="text-slate-200 font-semibold">HSO Trading</span> &bull;{" "}
                    {isEn ? "Status:" : "Estado:"}{" "}
                    <span className="text-amber-300 font-semibold">{currentStatus}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label={isEn ? "Close KYC modal" : "Cerrar modal KYC"}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              {/* Inline Error Banner */}
              {errorMsg && (
                <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Step 1: Document Type */}
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-slate-300 mb-2.5">
                  {isEn ? "1. Select document type" : "1. Selecciona el tipo de documento"}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {DOC_OPTIONS.map((opt) => {
                    const selected = docType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDocType(opt.id);
                          setErrorMsg(null);
                          if (opt.sides === 1) setBackDoc(null);
                        }}
                        className={`text-center px-3 py-3 rounded-xl border transition-all cursor-pointer ${
                          selected
                            ? "border-amber-500 bg-amber-500/12 shadow-[0_0_0_1px_rgba(245,158,11,0.35)]"
                            : "border-[#232F46] bg-[#131C2E] hover:border-slate-500"
                        }`}
                      >
                        <div className={`text-xs font-bold ${selected ? "text-amber-300" : "text-slate-100"}`}>
                          {isEn ? opt.titleEn : opt.titleEs}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {isEn ? opt.subtitleEn : opt.subtitleEs}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Front & Back Dropzones */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[11px] font-bold tracking-wider uppercase text-slate-300">
                    2.{" "}
                    {needsTwoSides
                      ? isEn
                        ? "Attach both sides of the document"
                        : "Adjunta ambas imágenes del documento"
                      : isEn
                        ? "Attach passport image"
                        : "Adjunta imagen del pasaporte"}
                  </span>
                  <span className="text-[11px] font-bold text-amber-400">
                    {needsTwoSides
                      ? isEn
                        ? "2 Photos Required"
                        : "2 Fotos Requeridas"
                      : isEn
                        ? "1 Photo Required"
                        : "1 Foto Requerida"}
                  </span>
                </div>

                <div className={`grid grid-cols-1 ${needsTwoSides ? "sm:grid-cols-2" : ""} gap-3.5`}>
                  {/* Front */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1.5">
                      <span className="text-slate-300 font-medium">
                        {needsTwoSides
                          ? isEn
                            ? "Side 1: Front"
                            : "Cara 1: Anverso (Frente)"
                          : isEn
                            ? "Main Page"
                            : "Página Principal"}
                      </span>
                      {frontDoc && (
                        <span className="text-emerald-400 font-bold">&#10003; {isEn ? "Ready" : "Listo"}</span>
                      )}
                    </div>
                    <input
                      ref={frontInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => handleSelectFile("front", e.target.files?.[0])}
                    />
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => frontInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") frontInputRef.current?.click();
                      }}
                      className={`h-28 rounded-xl border-2 border-dashed px-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        frontDoc
                          ? "border-emerald-500/60 bg-emerald-500/8 hover:bg-emerald-500/12"
                          : "border-[#2A3955] bg-[#121A2B] hover:border-amber-500/60"
                      }`}
                    >
                      {frontDoc ? (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            {frontDoc.previewUrl ? (
                              <img
                                src={frontDoc.previewUrl}
                                alt={isEn ? "Front" : "Anverso"}
                                className="w-14 h-14 rounded-lg object-cover border border-emerald-500/40 shrink-0"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-lg bg-[#1A253C] border border-emerald-500/40 flex items-center justify-center shrink-0">
                                <FileText className="w-6 h-6 text-emerald-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-emerald-300 truncate">
                                {frontDoc.filename}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {frontDoc.sizeKb} KB &bull; {isEn ? "Replace" : "Reemplazar"}
                              </div>
                            </div>
                          </div>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        </>
                      ) : (
                        <div className="w-full flex flex-col items-center justify-center text-center">
                          <Upload className="w-5 h-5 text-slate-400 mb-1.5" />
                          <span className="text-xs font-semibold text-slate-200">
                            {isEn ? "Upload " : "Subir "}
                            {needsTwoSides ? (isEn ? "Front" : "Anverso") : isEn ? "Passport" : "Pasaporte"}
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            {isEn ? "JPG, PNG, WEBP or PDF (max 5MB)" : "JPG, PNG, WEBP o PDF (máx 5MB)"}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Back */}
                  {needsTwoSides && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1.5">
                        <span className="text-slate-300 font-medium">
                          {isEn ? "Side 2: Back" : "Cara 2: Reverso (Dorso)"}
                        </span>
                        {backDoc && (
                          <span className="text-emerald-400 font-bold">&#10003; {isEn ? "Ready" : "Listo"}</span>
                        )}
                      </div>
                      <input
                        ref={backInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        className="hidden"
                        onChange={(e) => handleSelectFile("back", e.target.files?.[0])}
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => backInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") backInputRef.current?.click();
                        }}
                        className={`h-28 rounded-xl border-2 border-dashed px-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          backDoc
                            ? "border-emerald-500/60 bg-emerald-500/8 hover:bg-emerald-500/12"
                            : "border-[#2A3955] bg-[#121A2B] hover:border-amber-500/60"
                        }`}
                      >
                        {backDoc ? (
                          <>
                            <div className="flex items-center gap-3 min-w-0">
                              {backDoc.previewUrl ? (
                                <img
                                  src={backDoc.previewUrl}
                                  alt={isEn ? "Back" : "Reverso"}
                                  className="w-14 h-14 rounded-lg object-cover border border-emerald-500/40 shrink-0"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-lg bg-[#1A253C] border border-emerald-500/40 flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-6 h-6 text-emerald-400" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-emerald-300 truncate">
                                  {backDoc.filename}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  {backDoc.sizeKb} KB &bull; {isEn ? "Replace" : "Reemplazar"}
                                </div>
                              </div>
                            </div>
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          </>
                        ) : (
                          <div className="w-full flex flex-col items-center justify-center text-center">
                            <Upload className="w-5 h-5 text-slate-400 mb-1.5" />
                            <span className="text-xs font-semibold text-slate-200">
                              {isEn ? "Upload Back Side" : "Subir Reverso"}
                            </span>
                            <span className="text-[10px] text-slate-400 mt-0.5">
                              {isEn ? "JPG, PNG, WEBP or PDF (max 5MB)" : "JPG, PNG, WEBP o PDF (máx 5MB)"}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 3: Optional Verification Data */}
              <div className="rounded-xl border border-[#232F46] bg-[#11192A] p-4">
                <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase text-slate-300 mb-3">
                  <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isEn ? "Verification Details (Optional)" : "Datos de Verificación (Opcional)"}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={docNumber}
                    onChange={(e) => setDocNumber(e.target.value)}
                    placeholder={isEn ? "Document number" : "Número de documento"}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#25334D] bg-[#0B101B] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isEn ? "Full legal name" : "Nombre completo"}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#25334D] bg-[#0B101B] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[#1D283E] bg-[#0B101C]">
              <span className="text-xs text-slate-400">
                {isReadyToSubmit
                  ? isEn
                    ? `Ready to submit ${activeDocOption.sides} ${activeDocOption.sides === 1 ? "image" : "images"}`
                    : `Listo para enviar ${activeDocOption.sides} ${activeDocOption.sides === 1 ? "imagen" : "imágenes"}`
                  : isEn
                    ? `Uploaded ${readyCount}/${activeDocOption.sides} required images`
                    : `Cargadas ${readyCount}/${activeDocOption.sides} imágenes requeridas`}
              </span>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  {isEn ? "Cancel" : "Cancelar"}
                </button>
                <button
                  type="submit"
                  disabled={!isReadyToSubmit || submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-[#0D1321] text-xs font-extrabold tracking-wide transition-colors cursor-pointer"
                >
                  <span>
                    {submitting
                      ? isEn
                        ? "SUBMITTING..."
                        : "ENVIANDO..."
                      : isEn
                        ? `SUBMIT ${activeDocOption.sides} ${activeDocOption.sides === 1 ? "IMAGE" : "IMAGES"} & VERIFY`
                        : `ENVIAR ${activeDocOption.sides} ${activeDocOption.sides === 1 ? "IMAGEN" : "IMÁGENES"} Y VERIFICAR`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default KycExpressModal;
