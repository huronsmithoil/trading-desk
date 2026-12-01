import React from "react";
import { MessageCircle, Phone } from "lucide-react";

const GlobalFloatButtons: React.FC = () => {
  return (
    <div className="flex flex-col items-end gap-3 z-[9999]" aria-label="Quick Contact Actions">
      <a
        href="https://wa.me/+16625055091"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat WhatsApp"
        title="Chat WhatsApp"
        className="hso-floating-circle hso-type-whatsapp"
      >
        <MessageCircle className="w-6 h-6 text-white" />
      </a>

      <a
        href="tel:+18669545938"
        aria-label="Llamar +1 (866) 954-5938"
        title="+1 (866) 954-5938"
        className="hso-floating-circle hso-type-phone"
      >
        <Phone className="w-6 h-6 text-white" />
      </a>
    </div>
  );
};

export default GlobalFloatButtons;
