import { createContext, useContext } from "react";

export const BrandingContext = createContext({ schoolName: "School Name", logoDataUrl: null, address: "", phone: "", email: "", refresh: async () => {} });
export const useBranding = () => useContext(BrandingContext);
