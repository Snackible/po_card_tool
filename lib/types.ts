// ---------- Masters (reusable data the PO form picks from) ----------

export type CompanyProfile = {
  /** Shown in the big header box, top-left of the PO. A "\n" splits it over two lines. */
  headerName: string;
  /** Shown in the PO Number / Buyer strip. */
  buyer: string;
  defaultDeliverTo: string;
  defaultPaymentTerms: string;
  defaultShipVia: string;
  defaultQtyUnit: string;
};

/** One of a vendor's locations (a vendor can have several, each with its own GST no.). */
export type VendorAddress = {
  id: string;
  label: string;
  address: string;
  city: string;
  phone: string;
  gstNo: string;
};

export type Vendor = {
  id: string;
  /** Short label used in the PDF filename, e.g. "Eniluap - PO07Nov26-27.pdf". */
  shortName: string;
  name: string;
  companyName: string;
  email: string;
  vendorNo: string;
  addresses: VendorAddress[];
  /** Contact person at the vendor (from the sheet's POC column). */
  contactPerson?: string;
  /** "sheet" = read live from the Google Sheet (read-only here); otherwise added in the app. */
  source?: "sheet";
};

export type ShipTo = {
  id: string;
  label: string;
  companyName: string;
  address: string;
  city: string;
  phone: string;
  gstNo: string;
};

export type Product = {
  id: string;
  description: string;
  unitPrice: number;
  gstPercent: number;
  /** Vendor that supplies it; products without one are offered for every vendor. */
  vendorId?: string | null;
  category?: string;
  source?: "sheet";
};

export type Masters = {
  company: CompanyProfile;
  vendors: Vendor[];
  shipTos: ShipTo[];
  products: Product[];
};

// ---------- Purchase orders ----------

/** The vendor details as printed on one PO (a snapshot: later master edits don't change it). */
export type VendorBlock = {
  name: string;
  companyName: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  gstNo: string;
};
export type ShipToBlock = Omit<ShipTo, "id" | "label">;

export type POLine = {
  key: string;
  /** The product this line was picked from, if any (lets a vendor switch re-price or drop it). */
  productId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  gstPercent: number;
};

export type PODraft = {
  /** Running number within the month, e.g. 7 -> "PO/07/Nov/26-27". */
  sequence: number;
  /** YYYY-MM-DD */
  poDate: string;
  fileLabel: string;
  headerName: string;
  buyer: string;
  vendorId: string | null;
  vendorAddressId: string | null;
  vendorNo: string;
  vendor: VendorBlock;
  shipTo: ShipToBlock;
  deliverTo: string;
  paymentTerms: string;
  shipVia: string;
  qtyUnit: string;
  lines: POLine[];
};

export type POMeta = {
  id: string;
  poNumber: string;
  poDate: string;
  fileLabel: string;
  vendorName: string;
  shipToCity: string;
  itemCount: number;
  totalNet: number;
  createdAt: string;
  updatedAt?: string;
};

export type PORecord = PODraft & POMeta;
