import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../utils/api';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import { BrowserMultiFormatReader } from '@zxing/browser';

const emptyForm = {
  barcode: '', name: '', brand_name: '', dosage: '',
  unit: 'tablet', price: '', cost_price: '',
  stock_quantity: '', low_stock_alert: 10, expiry_date: '',
  mfg_date: '', category_id: '', note: ''
};

const UNITS = ['tablet','capsule','bottle','piece','box','sachet','ampoule','vial','syrup','drops'];

const stockBadge = s => {
  if (s === 'Out of Stock') return { bg: '#fee2e2', color: '#dc2626' };
  if (s === 'Low Stock')    return { bg: '#fef3c7', color: '#d97706' };
  return                           { bg: '#dcfce7', color: '#16a34a' };
};

const expiryBadge = s => {
  if (s === 'Expired')       return { bg: '#fee2e2', color: '#dc2626' };
  if (s === 'Expiring Soon') return { bg: '#fef3c7', color: '#d97706' };
  return                            { bg: '#dcfce7', color: '#16a34a' };
};

function Badge({ label, bg, color }) {
  return (
    <span style={{ background: bg, color, padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}>
      {label}
    </span>
  );
}

const inp = {
  padding: '8px 12px', border: '1.5px solid #e5e7eb',
  borderRadius: 8, fontSize: 13, boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit'
};
const lbl = {
  display: 'block', fontSize: 11, fontWeight: 600, color: '#6b7280',
  marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em'
};

// Inline error message component
const ErrMsg = ({ msg }) => msg
  ? <div style={{ fontSize: 11, color: '#dc2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
      {msg} <span>!</span>
    </div>
  : null;

// Block negative key input on number fields
const noNeg = e => { if (e.key === '-' || e.key === 'e') e.preventDefault(); };

// Spin + drag CSS — scoped to inventory only
const spinStyle = document.createElement('style');
spinStyle.textContent = `
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  .inv-row-dragging { opacity: 0.45; }
  .inv-row-dragover { outline: 2px dashed #065f46; outline-offset: -2px; background: #f0fdf4 !important; }
`;
document.head.appendChild(spinStyle);

export default function Inventory() {
  const { isOwner } = useAuth();
  const [products, setProducts]         = useState([]);
  const [search, setSearch]             = useState('');
  const [searchInput, setSearchInput]   = useState('');
  const [stockFilter, setStockFilter]   = useState('All');
  const [expiryFilter, setExpiryFilter] = useState('All');
  const [entries, setEntries]           = useState(10);
  const [modal, setModal]               = useState(null);
  const [form, setForm]                 = useState(emptyForm);
  const [editId, setEditId]             = useState(null);
  const [stockForm, setStockForm]       = useState({ type: 'in', quantity: '', reason: '' });
  const [stockHistory, setStockHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [batchForm, setBatchForm]       = useState({ quantity: '', expiry_date: '', mfg_date: '', received_at: new Date().toISOString().slice(0,10), reason: '' });
  const [historyTab, setHistoryTab]     = useState('inbound'); // 'inbound' | 'outbound'
  const [selectedTx, setSelectedTx]    = useState(null); // transaction detail view
  const [page, setPage]                 = useState(1);
  const [totalPages, setTotalPages]     = useState(1);
  const [totalCount, setTotalCount]     = useState(0);
  const [refreshing, setRefreshing]     = useState(false);
  const [batchPage, setBatchPage]       = useState(1);
  const [batchPerPage, setBatchPerPage] = useState(10);
  const [batchFilter, setBatchFilter]   = useState('active');
  const [batchSearch, setBatchSearch]   = useState('');
  const [formErrors, setFormErrors]     = useState({});
  const [batchErrors, setBatchErrors]   = useState({});
  const [batchOrder, setBatchOrder]     = useState([]);
  const dragItem                        = useRef(null);
  const dragOver                        = useRef(null);
  const prodDragItem                    = useRef(null);
  const prodDragOver                    = useRef(null);
  const [productOrder, setProductOrder] = useState([]);
  const [suggestions, setSuggestions]       = useState([]);
  const [activeSuggIdx, setActiveSuggIdx]   = useState(-1);
  const [categories, setCategories]     = useState([]);
  const [suppliers, setSuppliers]       = useState([]);
  const [archiveModal, setArchiveModal] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archivedView, setArchivedView] = useState(false);
  const [archivedProducts, setArchivedProducts] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [tab, setTab]                       = useState('active'); // 'active' | 'archived'
  const [archived, setArchived]             = useState([]);
  const [archivePage, setArchivePage]       = useState(1);
  const [archiveTotal, setArchiveTotal]     = useState(0);
  const [archivePages, setArchivePages]     = useState(1);
  const [archiveSearch, setArchiveSearch]   = useState('');

  // Camera Scanner State
  const [showScanner, setShowScanner]   = useState(false);
  const [scanning, setScanning]         = useState(false);
  const [cameras, setCameras]           = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const videoRef   = useRef(null);
  const readerRef  = useRef(null);
  const controlsRef = useRef(null);
  const scanRef    = useRef();

  const load = async () => {
    try {
      const expiryParam = expiryFilter === 'Near Expired' ? 'expiring'
                        : expiryFilter === 'Expired'      ? 'expired'
                        : '';
      const params = {
        search, page, limit: entries,
        ...(stockFilter === 'Low Stock'   ? { low_stock: '1' } : {}),
        ...(expiryParam                   ? { expiry_status: expiryParam } : {}),
        ...(categoryFilter                ? { category_id: categoryFilter } : {}),
      };
      const { data } = await api.get('/products', { params });
      let filtered = data.products;
      if (stockFilter === 'In Stock') filtered = filtered.filter(p => p.stock_status === 'In Stock');
      setProducts(filtered);
      setTotalPages(data.pages);
      setTotalCount(data.total);
    } catch { toast.error('Failed to load products'); }
  };

  const loadMeta = async () => {
    try {
      const [catRes, supRes] = await Promise.all([
        api.get('/products/categories'),
        api.get('/products/suppliers'),
      ]);
      setCategories(Array.isArray(catRes.data) ? catRes.data : []);
      setSuppliers(Array.isArray(supRes.data) ? supRes.data : []);
    } catch {}
  };

  const loadArchivedProducts = async () => {
    try {
      const { data } = await api.get('/products/archived', { params: { limit: 100 } });
      setArchivedProducts(data.products || []);
    } catch {}
  };

  const loadArchived = async () => {
    try {
      const { data } = await api.get('/products/archived', { params: { search: archiveSearch, page: archivePage, limit: 10 } });
      setArchived(data.products || []);
      setArchiveTotal(data.total || 0);
      setArchivePages(data.pages || 1);
    } catch {}
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await load();
    setTimeout(() => setRefreshing(false), 600);
    toast.success('Inventory refreshed');
  };

  useEffect(() => { load(); }, [search, stockFilter, expiryFilter, categoryFilter, entries, page]);
  useEffect(() => { loadMeta(); }, []);
  useEffect(() => { if (tab === 'archived') loadArchived(); }, [tab, archiveSearch, archivePage]);

  // Lock the Layout <main> scroll while Inventory is mounted
  useEffect(() => {
    const main = document.querySelector('main');
    if (main) { main.style.overflow = 'hidden'; }
    return () => { if (main) { main.style.overflow = ''; } };
  }, []);

  const stopScanner = () => {
    try {
      if (controlsRef.current) {
        controlsRef.current.stop();
        controlsRef.current = null;
      }
    } catch {}
    setScanning(false);
    setShowScanner(false);
  };

  const startScanner = async () => {
    setShowScanner(true);
    setScanning(true);
    try {
      const devices = await BrowserMultiFormatReader.listVideoInputDevices();
      setCameras(devices);
      const cameraId = selectedCamera || devices[0]?.deviceId;
      if (!cameraId) { toast.error('No camera found'); setScanning(false); return; }
      setSelectedCamera(cameraId);

      const reader = new BrowserMultiFormatReader();
      readerRef.current = reader;

      setTimeout(async () => {
        try {
          const controls = await reader.decodeFromVideoDevice(
            cameraId,
            videoRef.current,
            async (result, err) => {
              if (result) {
                const code = result.getText();
                stopScanner();
                toast.success(`Barcode scanned: ${code}`);
                await lookupBarcode(code);
              }
            }
          );
          controlsRef.current = controls;
        } catch (err) {
          toast.error('Cannot access camera. Please allow camera permission.');
          setScanning(false);
          setShowScanner(false);
        }
      }, 300);
    } catch (err) {
      toast.error('Camera error: ' + err.message);
      setScanning(false);
    }
  };

  const lookupBarcode = async (code, fromModal = false) => {
    if (fromModal) return; // Never trigger lookup from inside a modal
    try {
      const { data } = await api.get(`/products/barcode/${code}`);
      // Product found — open Stock Batch modal directly
      await openStock(data);
      toast.success(`Found: ${data.name}`);
    } catch {
      setEditId(null);
      setModal('add');

      try {
        const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${code}.json`);
        const json = await res.json();

        if (json.status === 1 && json.product) {
          const p = json.product;

          let expiry_date = '';
          const raw = p.expiration_date || '';
          if (raw) {
            const parts = raw.split(/[\/\-]/);
            if (parts.length === 2) {
              const [a, b] = parts;
              expiry_date = a.length === 4 ? `${a}-${b}-01` : `${b}-${a}-01`;
            } else if (parts.length === 3) {
              expiry_date = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
          }

          const dosageMatch = (p.product_name || '').match(/\d+\s*mg|\d+\s*ml|\d+\s*mcg/i);

          const rawQty = (p.quantity || '').toLowerCase();
          let unit = 'tablet';
          if (rawQty.includes('ml') || rawQty.includes('syrup') || (p.product_name||'').toLowerCase().includes('syrup')) unit = 'syrup';
          else if ((p.product_name||'').toLowerCase().includes('drop')) unit = 'drops';
          else if ((p.product_name||'').toLowerCase().includes('capsule')) unit = 'capsule';
          else if ((p.product_name||'').toLowerCase().includes('vial')) unit = 'vial';
          else if ((p.product_name||'').toLowerCase().includes('ampoule')) unit = 'ampoule';
          else if ((p.product_name||'').toLowerCase().includes('sachet')) unit = 'sachet';
          else if ((p.product_name||'').toLowerCase().includes('bottle')) unit = 'bottle';

          setForm({
            ...emptyForm,
            barcode: code,
            name: p.generic_name || p.product_name_en || p.product_name || '',
            brand_name: p.brands || '',
            dosage: dosageMatch ? dosageMatch[0].replace(/\s/g, '') : '',
            unit,
            expiry_date,
          });

          toast.success('Product info found! Please verify and complete the form.');
        } else {
          setForm({ ...emptyForm, barcode: code });
          toast('New product — fill in details');
        }
      } catch {
        setForm({ ...emptyForm, barcode: code });
        toast('New product — fill in details');
      }
    }
  };

  useEffect(() => { return () => stopScanner(); }, []);

  // ── Auto-focus search when no modal open ──
  useEffect(() => {
    if (modal === null && !archiveModal && !deleteModal && !showScanner && !archivedView) {
      const t = setTimeout(() => scanRef.current?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [modal, archiveModal, deleteModal, showScanner, archivedView]);

  // ── Click anywhere refocuses search bar ──
  useEffect(() => {
    const handleClick = (e) => {
      const tag = e.target?.tagName;
      const inModal    = e.target?.closest('[data-modal]');
      const inArchive  = e.target?.closest('[data-archive-panel]');
      // Don't steal focus from any interactive element or the archive panel
      if (inModal || inArchive) return;
      if (['BUTTON','SELECT','A','INPUT','TEXTAREA'].includes(tag)) return;
      if (modal !== null || archiveModal || deleteModal) return;
      setTimeout(() => scanRef.current?.focus(), 50);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [modal, archiveModal]);

  // ── Global Keyboard Shortcuts ──
  useEffect(() => {
    const handleKey = (e) => {
      const isInput = ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName);
      const anyModal = modal !== null || archiveModal || deleteModal;

      // F1 or /: Focus search
      if ((e.key === 'F1' || (e.key === '/' && !isInput)) && !anyModal) {
        e.preventDefault();
        scanRef.current?.focus();
        scanRef.current?.select();
        toast('Search focused', { icon: '', id: 'inv-search' });
        return;
      }

      // F2: Camera scan
      if (e.key === 'F2' && !anyModal) {
        e.preventDefault();
        startScanner();
        return;
      }

      // F3 / N: Add new medicine
      if ((e.key === 'F3' || (e.key.toLowerCase() === 'n' && !isInput)) && !anyModal) {
        e.preventDefault();
        openAdd();
        return;
      }

      // Escape: close modal / scanner / archive modal
      if (e.key === 'Escape') {
        if (archiveModal)     { setArchiveModal(false); return; }
        if (modal === 'batch') { setModal(null); setBatchErrors({}); return; }
        if (modal !== null)   { setModal(null); setFormErrors({}); setBatchErrors({}); setSelectedTx(null); return; }
        if (showScanner)      { stopScanner(); return; }
        return;
      }

      // A: Add batch (when stock history modal is open)
      if ((e.key === 'a' || e.key === 'A') && !isInput && modal === 'history' && !selectedTx) {
        e.preventDefault();
        openBatch('in');
        return;
      }

      // F5 / R: Refresh (no modal)
      if ((e.key === 'F5' || (e.key.toLowerCase() === 'r' && !isInput && !anyModal))) {
        e.preventDefault();
        handleRefresh();
        return;
      }

      // Delete: Clear search (no modal, not in input)
      if (e.key === 'Delete' && !isInput && !anyModal) {
        e.preventDefault();
        setSearchInput('');
        setSearch('');
        setSuggestions([]);
        setPage(1);
        toast('Search cleared', { icon: '', id: 'inv-clear' });
        return;
      }

      // ← →: Previous / Next page (no modal, no input)
      if (e.key === 'ArrowLeft' && !isInput && !anyModal) {
        e.preventDefault();
        setPage(p => {
          const next = Math.max(1, p - 1);
          if (next !== p) toast(`Page ${next}`, { id: 'inv-page' });
          return next;
        });
        return;
      }
      if (e.key === 'ArrowRight' && !isInput && !anyModal) {
        e.preventDefault();
        setPage(p => {
          const next = Math.min(totalPages, p + 1);
          if (next !== p) toast(`Page ${next}`, { id: 'inv-page' });
          return next;
        });
        return;
      }

      // E: Edit first visible product
      if (e.key.toLowerCase() === 'e' && !isInput && !anyModal && products.length > 0) {
        e.preventDefault();
        const list = productOrder.length === products.length ? productOrder : products;
        openEdit(list[0]);
        return;
      }

      // S: Open stock history of first visible product (no modal)
      if (e.key.toLowerCase() === 's' && !isInput && !anyModal && products.length > 0) {
        e.preventDefault();
        const list = productOrder.length === products.length ? productOrder : products;
        openStock(list[0]);
        return;
      }

      // [ / ]: Decrease / Increase entries per page (no modal, no input)
      if (e.key === '[' && !isInput && !anyModal) {
        e.preventDefault();
        const opts = [10, 25, 50, 100];
        setEntries(prev => {
          const i = opts.indexOf(prev);
          const next = i > 0 ? opts[i - 1] : prev;
          if (next !== prev) toast(`Show ${next} entries`, { icon: '', id: 'inv-entries' });
          return next;
        });
        return;
      }
      if (e.key === ']' && !isInput && !anyModal) {
        e.preventDefault();
        const opts = [10, 25, 50, 100];
        setEntries(prev => {
          const i = opts.indexOf(prev);
          const next = i < opts.length - 1 ? opts[i + 1] : prev;
          if (next !== prev) toast(`Show ${next} entries`, { icon: '', id: 'inv-entries' });
          return next;
        });
        return;
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [modal, archiveModal, showScanner, selectedTx, isOwner, products, productOrder, totalPages]);


  const handleSearch = () => { setSearch(searchInput); setPage(1); setSuggestions([]); setActiveSuggIdx(-1); };

  // Live search suggestions as user types
  const handleSearchChange = async e => {
    const val = e.target.value;
    setSearchInput(val);
    if (val.trim().length < 1) { setSuggestions([]); setActiveSuggIdx(-1); return; }
    try {
      const { data } = await api.get(`/products/search?q=${encodeURIComponent(val.trim())}`);
      if (Array.isArray(data)) {
        setSuggestions(data.slice(0, 8));
        setActiveSuggIdx(0);
      }
    } catch { setSuggestions([]); }
  };

  const handleSearchKeyDown = e => {
    if (modal !== null) return;
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveSuggIdx(i => (i + 1) % suggestions.length); return; }
      if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveSuggIdx(i => (i - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (activeSuggIdx >= 0 && suggestions[activeSuggIdx]) {
          setSearchInput(suggestions[activeSuggIdx].name);
          setSearch(suggestions[activeSuggIdx].name);
          setSuggestions([]);
          setActiveSuggIdx(-1);
          setPage(1);
        } else {
          handleSearch();
        }
        return;
      }
      if (e.key === 'Escape') { setSuggestions([]); setActiveSuggIdx(-1); return; }
    } else {
      if (e.key === 'Enter') {
        e.preventDefault();
        // Read directly from DOM — barcode scanners type faster than React state updates
        const raw = (scanRef.current?.value || searchInput).trim();
        // Barcode: no spaces, 6–25 chars, alphanumeric/dashes only
        const isBarcode = /^[a-zA-Z0-9-]{6,25}$/.test(raw);
        if (isBarcode) {
          setSearchInput('');
          setSearch('');
          setSuggestions([]);
          lookupBarcode(raw);
        } else {
          handleSearch();
        }
      }
    }
  };

  const openAdd  = () => { setForm(emptyForm); setEditId(null); setFormErrors({}); setModal('add'); };
  const openEdit = async p => {
    try {
      const { data } = await api.get(`/products/${p.id}`);
      setForm({
        barcode: data.barcode || '', name: data.name, brand_name: data.brand_name || '',
        dosage: data.dosage || '', unit: data.unit, price: data.price, cost_price: data.cost_price,
        stock_quantity: data.stock_quantity, low_stock_alert: data.low_stock_alert,
        expiry_date: data.expiry_date?.slice(0,10) || '',
        mfg_date: data.mfg_date?.slice(0,10) || '',
        category_id: data.category_id || '', note: data.note || '',
      });
    } catch {
      setForm({
        barcode: p.barcode || '', name: p.name, brand_name: p.brand_name || '',
        dosage: p.dosage || '', unit: p.unit, price: p.price, cost_price: p.cost_price,
        stock_quantity: p.stock_quantity, low_stock_alert: p.low_stock_alert,
        expiry_date: p.expiry_date?.slice(0,10) || '',
        mfg_date: p.mfg_date?.slice(0,10) || '',
        category_id: p.category_id || '', note: p.note || '',
      });
    }
    setEditId(p.id);
    setFormErrors({});
    setModal('edit');
  };
  const openStock = async p => {
    setSelectedProduct(p);
    setEditId(p.id);
    setSelectedTx(null);
    setBatchPage(1);
    setBatchOrder([]);
    setBatchSearch('');
    setModal('history');
    setHistoryLoading(true);
    setStockHistory([]);
    try {
      const { data } = await api.get(`/products/${p.id}/movements`, { params: { limit: 200 } });
      // controller returns { movements, total, page, pages }
      const list = Array.isArray(data) ? data : (data.movements || []);
      setStockHistory(list);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Unknown error';
      toast.error(`Failed to load: ${msg}`);
      setStockHistory([]);
    }
    setHistoryLoading(false);
  };

  const openBatch = (type = 'in') => {
    // Auto-generate batch number based on type and existing count
    const inbound  = stockHistory.filter(m => m.type === 'in');
    const outbound = stockHistory.filter(m => m.type === 'out' || m.type === 'sale');
    const nextNum  = type === 'in'
      ? String(inbound.length + 1).padStart(3, '0')
      : String(outbound.length + 1).padStart(3, '0');
    const batchNo  = type === 'in' ? `INB-${nextNum}` : `OUT-${nextNum}`;
    setBatchForm({ type, batch_no: batchNo, quantity: '', expiry_date: '', mfg_date: '', received_at: new Date().toISOString().slice(0,10), reason: '' });
    setModal('batch');
  };

  const handleBatch = async () => {
    const errs = {};
    const qty = parseInt(batchForm.quantity);
    if (!batchForm.quantity || qty <= 0) errs.quantity = 'Quantity is required';
    else if (qty < 0)                    errs.quantity = 'Quantity cannot be negative';
    else if (batchForm.type === 'out' && selectedProduct && qty > selectedProduct.stock_quantity) {
      errs.quantity = `Insufficient stock — only ${selectedProduct.stock_quantity} available`;
    }
    if (!batchForm.expiry_date) errs.expiry_date = 'Expiration date is required';
    if (!batchForm.mfg_date)    errs.mfg_date    = 'Mfg date is required';
    if (Object.keys(errs).length > 0) { setBatchErrors(errs); return; }
    setBatchErrors({});
    try {
      await api.patch(`/products/${editId}/stock`, {
        type:        batchForm.type || 'in',
        quantity:    parseInt(batchForm.quantity),
        reason:      batchForm.reason || `${batchForm.batch_no} – ${batchForm.type === 'in' ? 'Batch received' : 'Stock out'} ${new Date().toISOString().slice(0,10)}`,
        batch_no:    batchForm.batch_no,
        expiry_date: batchForm.expiry_date || undefined,
        mfg_date:    batchForm.mfg_date    || undefined,
        received_at: new Date().toISOString().slice(0,10),
      });
      toast.success('Batch saved!');
      load();
      setModal(null);
    } catch (err) { toast.error(err.response?.data?.message || 'Error'); }
  };

  const handleSave = async () => {
    const errors = {};
    if (!editId && !form.barcode?.trim())                errors.barcode        = 'Barcode is required';
    if (!form.name?.trim())                          errors.name           = 'Medicine name is required';
    if (!form.brand_name?.trim())                    errors.brand_name     = 'Brand name is required';
    if (!form.dosage?.trim())                        errors.dosage         = 'Dosage is required';
    if (form.price === '' || form.price === null)    errors.price          = 'Selling price is required';
    else if (parseFloat(form.price) < 0)             errors.price          = 'Price cannot be negative';
    if (form.cost_price === '' || form.cost_price === null) errors.cost_price = 'Cost price is required';
    else if (parseFloat(form.cost_price) < 0)        errors.cost_price     = 'Cost price cannot be negative';
    if (!editId) {
      if (form.stock_quantity === '' || form.stock_quantity === null) errors.stock_quantity = 'Initial stock qty is required';
      else if (parseInt(form.stock_quantity) < 0)    errors.stock_quantity  = 'Stock qty cannot be negative';
    }
    if (form.low_stock_alert === '' || form.low_stock_alert === null) errors.low_stock_alert = 'Low stock alert is required';
    else if (parseInt(form.low_stock_alert) < 0)     errors.low_stock_alert = 'Cannot be negative';
    if (!form.expiry_date)  errors.expiry_date = 'Expiry date is required';
    if (!form.mfg_date)     errors.mfg_date    = 'Mfg date is required';
    if (form.mfg_date && form.expiry_date && new Date(form.mfg_date) >= new Date(form.expiry_date))
      errors.mfg_date = 'Mfg date must be before expiry date';

    if (Object.keys(errors).length > 0) { setFormErrors(errors); return; }
    setFormErrors({});
    try {
      if (editId) { await api.put(`/products/${editId}`, form); toast.success('Product updated!'); }
      else        { await api.post('/products', form);          toast.success('Product added!'); }
      setModal(null); load();
    } catch (err) { toast.error(err.response?.data?.message || 'Error saving'); }
  };

  const handleStock = async () => {
    if (!stockForm.quantity) { toast.error('Enter quantity'); return; }
    try {
      await api.patch(`/products/${editId}/stock`, stockForm);
      toast.success('Stock updated!');
      setModal(null); load();
    } catch (err) { toast.error(err.response?.data?.message || 'Error'); }
  };

  const handleDelete = (idOrProduct) => {
    const product = typeof idOrProduct === 'object'
      ? idOrProduct
      : (products.find(p => p.id === idOrProduct) || archivedProducts.find(p => p.id === idOrProduct));
    if (!product) return;
    setDeleteTarget(product);
    setDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      // Always soft delete — move to archived, never remove from DB
      await api.patch(`/products/${deleteTarget.id}/archive`, { reason: 'Deleted by user' });
      toast.success(`${deleteTarget.name} deleted`);
      setDeleteModal(false);
      setDeleteTarget(null);
      load();
      loadArchivedProducts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    }
  };

  const openArchive = p => { setArchiveTarget(p); setArchiveReason(''); setArchiveModal(true); };

  const handleArchive = async () => {
    if (!archiveReason.trim()) { toast.error('Archive reason is required'); return; }
    try {
      await api.patch(`/products/${archiveTarget.id}/archive`, { reason: archiveReason });
      toast.success(`${archiveTarget.name} archived`);
      setArchiveModal(false); setArchiveTarget(null); setArchiveReason('');
      load();
      setArchivedView(true);
      loadArchivedProducts();
    } catch (err) { toast.error(err.response?.data?.message || 'Archive failed'); }
  };

  const handleRestore = async p => {
    try {
      await api.patch(`/products/${p.id}/restore`);
      toast.success(`${p.name} restored`);
      loadArchivedProducts();
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Restore failed'); }
  };

  const handleExport = () => {
    const headers = ['ID','Name','Brand','Dosage','Unit','Price','Cost Price','Stock Qty','Stock Status','Expiry Date'];
    const rows = products.map(p => [
      p.id, p.name, p.brand_name || '', p.dosage || '', p.unit,
      p.price, p.cost_price, p.stock_quantity, p.stock_status,
      p.expiry_date ? p.expiry_date.slice(0,10) : ''
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'inventory.csv'; a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported successfully!');
  };

  const handleImport = e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      const lines = ev.target.result.split('\n').slice(1);
      let success = 0;
      for (const line of lines) {
        if (!line.trim()) continue;
        const [, name, brand_name, dosage, unit, price, cost_price, stock_quantity,, expiry_date] = line.split(',');
        try {
          await api.post('/products', {
            barcode: Date.now().toString(),
            name: name?.trim(), brand_name: brand_name?.trim(), dosage: dosage?.trim(),
            unit: unit?.trim() || 'tablet', price: parseFloat(price) || 0,
            cost_price: parseFloat(cost_price) || 0,
            stock_quantity: parseInt(stock_quantity) || 0,
            low_stock_alert: 10,
            expiry_date: expiry_date?.trim() || null
          });
          success++;
        } catch {}
      }
      toast.success(`Imported ${success} products!`);
      load();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const f   = k => e => setForm(p => ({ ...p, [k]: e.target.value }));
  const sel = { ...inp, width: 'auto', cursor: 'pointer', background: '#fff' };

  // Arrow-key navigation between fields
  const navField = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const modal = e.target.closest('[data-modal]') || document;
    const fields = Array.from(modal.querySelectorAll('input[data-nav], select[data-nav], textarea[data-nav]'));
    const idx = fields.indexOf(e.target);
    if (idx === -1) return;
    const next = e.key === 'ArrowDown' ? fields[idx + 1] : fields[idx - 1];
    if (next) { next.focus(); try { next.select(); } catch(_) {} }
  };

  return (
    <Layout>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexShrink: 0 }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: 0 }}>Inventory</h1>
            <p style={{ color: '#6b7280', fontSize: 13, margin: '3px 0 0' }}>
              {totalCount} active product{totalCount !== 1 ? 's' : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {/* Archive Toggle */}
            <button onClick={() => { setArchivedView(v => { const next = !v; if (next) loadArchivedProducts(); return next; }); }}
              style={{ padding: '8px 14px', background: archivedView ? '#065f46' : '#fff', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', color: archivedView ? '#fff' : '#374151' }}>
               Archive
            </button>
            {/* Import */}
            <label style={{ padding: '8px 16px', background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', color: '#374151', display: 'flex', alignItems: 'center', gap: 6 }}>
              Import
              <input type="file" accept=".csv" onChange={handleImport} style={{ display: 'none' }} />
            </label>
            {/* Export */}
            <button onClick={handleExport} style={{ padding: '8px 16px', background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer', color: '#374151' }}>
              Export
            </button>
            {/* Add */}
            <button onClick={openAdd} style={{ padding: '8px 18px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              + Add Medicine
            </button>
          </div>
        </div>

        {/* Archive Panel (inline, like Benchmark) */}
        {archivedView && (() => {
          const archFiltered = archivedProducts.filter(p =>
            !archiveSearch ||
            p.name?.toLowerCase().includes(archiveSearch.toLowerCase()) ||
            p.brand_name?.toLowerCase().includes(archiveSearch.toLowerCase())
          );
          const archPerPage = 20;
          const archTotalPgs = Math.max(1, Math.ceil(archFiltered.length / archPerPage));
          const archSafePage = Math.min(archivePage, archTotalPgs);
          const archPaginated = archFiltered.slice((archSafePage - 1) * archPerPage, archSafePage * archPerPage);
          return (
          <div data-archive-panel style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', marginBottom: '1rem', flexShrink: 0, maxHeight: '45vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* Panel Header */}
            <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fffbeb', flexShrink: 0 }}>
              <div>
                <span style={{ fontWeight: 700, fontSize: 14, color: '#92400e' }}>Archived Products</span>
                <span style={{ fontSize: 12, color: '#b45309', marginLeft: 8 }}>{archivedProducts.length} archived — all data preserved</span>
              </div>
              <input
                placeholder="Search archived..."
                value={archiveSearch}
                onChange={e => { setArchiveSearch(e.target.value); setArchivePage(1); }}
                onKeyDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
                style={{ ...inp, width: 200, fontSize: 12 }}
              />
            </div>
            {/* Table — scrollable */}
            <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
              {archFiltered.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem', color: '#9ca3af' }}>No archived products</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead style={{ background: '#fef3c7', position: 'sticky', top: 0, zIndex: 1 }}>
                    <tr>
                      {['PRODUCT','BRAND','BARCODE','ARCHIVED AT','REASON','ARCHIVED BY','ACTIONS'].map(h => (
                        <th key={h} style={{ padding: '9px 14px', textAlign: 'left', color: '#92400e', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1.5px solid #fde68a', whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {archPaginated.map((p, i) => (
                      <tr key={p.id} style={{ borderBottom: '1px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                        <td style={{ padding: '9px 14px', fontWeight: 600 }}>{p.name}</td>
                        <td style={{ padding: '9px 14px', color: '#6b7280' }}>{p.brand_name || '—'}</td>
                        <td style={{ padding: '9px 14px', color: '#6b7280', fontFamily: 'monospace', fontSize: 12 }}>{p.barcode || '—'}</td>
                        <td style={{ padding: '9px 14px', color: '#6b7280', fontSize: 12, whiteSpace: 'nowrap' }}>
                          {p.archived_at ? new Date(p.archived_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}
                        </td>
                        <td style={{ padding: '9px 14px', color: '#6b7280', fontSize: 12, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.archive_reason || '—'}</td>
                        <td style={{ padding: '9px 14px', color: '#6b7280', fontSize: 12 }}>{p.archived_by_name || '—'}</td>
                        <td style={{ padding: '9px 14px' }}>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={() => handleRestore(p)}
                              style={{ padding: '4px 12px', background: '#dcfce7', color: '#16a34a', border: '1px solid #86efac', borderRadius: 6, fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                              Restore
                            </button>
                            <button onClick={() => { setDeleteTarget(p); setDeleteModal(true); }}
                              style={{ padding: '4px 12px', background: '#fff', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: 6, fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                              Del
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {/* Footer — count + pagination */}
            <div style={{ padding: '0.6rem 1.25rem', borderTop: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <span style={{ fontSize: 12, color: '#9ca3af' }}>
                Showing {archFiltered.length === 0 ? 0 : (archSafePage - 1) * archPerPage + 1}–{Math.min(archSafePage * archPerPage, archFiltered.length)} of {archFiltered.length} archived products
              </span>
              {archTotalPgs > 1 && (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button onClick={() => setArchivePage(p => Math.max(1, p - 1))} disabled={archSafePage === 1}
                    style={{ padding: '3px 10px', border: '1px solid #e5e7eb', borderRadius: 6, fontSize: 11, cursor: archSafePage === 1 ? 'not-allowed' : 'pointer', background: '#fff', color: archSafePage === 1 ? '#d1d5db' : '#374151' }}>
                    Prev
                  </button>
                  {Array.from({ length: archTotalPgs }, (_, i) => i + 1).map(pg => (
                    <button key={pg} onClick={() => setArchivePage(pg)}
                      style={{ padding: '3px 8px', border: '1.5px solid', borderRadius: 6, fontSize: 11, cursor: 'pointer', borderColor: pg === archSafePage ? '#065f46' : '#e5e7eb', background: pg === archSafePage ? '#065f46' : '#fff', color: pg === archSafePage ? '#fff' : '#374151', fontWeight: pg === archSafePage ? 700 : 400 }}>
                      {pg}
                    </button>
                  ))}
                  <button onClick={() => setArchivePage(p => Math.min(archTotalPgs, p + 1))} disabled={archSafePage === archTotalPgs}
                    style={{ padding: '3px 10px', border: '1px solid #e5e7eb', borderRadius: 6, fontSize: 11, cursor: archSafePage === archTotalPgs ? 'not-allowed' : 'pointer', background: '#fff', color: archSafePage === archTotalPgs ? '#d1d5db' : '#374151' }}>
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>
          );
        })()}

        {/* Filters Row — hidden when archived view is open */}
        {!archivedView && <div style={{ display: 'flex', gap: 8, marginBottom: '0.75rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#374151' }}>
              <span>Show</span>
              <select value={entries} onChange={e => { setEntries(Number(e.target.value)); setPage(1); }} style={sel}>
                {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              <span>entries</span>
            </div>
            <select value={stockFilter} onChange={e => { setStockFilter(e.target.value); setPage(1); }} style={sel}>
              <option value="All">All Stock</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
            <select value={expiryFilter} onChange={e => { setExpiryFilter(e.target.value); setPage(1); }} style={sel}>
              <option value="All">All Expiry</option>
              <option value="Valid">Valid</option>
              <option value="Near Expired">Near Expired</option>
              <option value="Expired">Expired</option>
            </select>
            <select value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }} style={sel}>
              <option value="">All Categories</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 6, position: 'relative' }}>
            <div style={{ position: 'relative' }}>
              <input ref={scanRef} autoFocus placeholder="Search name, brand or scan barcode..."
                value={searchInput}
                onChange={handleSearchChange}
                onKeyDown={handleSearchKeyDown}
                onBlur={() => setTimeout(() => { setSuggestions([]); setActiveSuggIdx(-1); }, 150)}
                style={{ ...inp, width: 300 }} />
              {searchInput && (
                <button onClick={() => { setSearch(''); setSearchInput(''); setSuggestions([]); setPage(1); }}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', fontSize: 13, color: '#9ca3af', cursor: 'pointer' }}>x</button>
              )}
              {/* Live suggestions dropdown */}
              {suggestions.length > 0 && (
                <div style={{ position: 'absolute', top: '110%', left: 0, right: 0, background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', zIndex: 200, boxShadow: '0 10px 25px rgba(0,0,0,0.12)', overflow: 'hidden', minWidth: 360 }}>
                  {suggestions.map((p, idx) => (
                    <div key={p.id}
                      onMouseDown={() => {
                        setSearchInput(p.name);
                        setSearch(p.name);
                        setSuggestions([]);
                        setActiveSuggIdx(-1);
                        setPage(1);
                      }}
                      onMouseEnter={() => setActiveSuggIdx(idx)}
                      style={{
                        padding: '10px 14px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        fontSize: 12, borderBottom: '1px solid #f3f4f6',
                        background: activeSuggIdx === idx ? '#f0fdf4' : '#fff',
                        borderLeft: activeSuggIdx === idx ? '4px solid #065f46' : '4px solid transparent'
                      }}>
                      <div>
                        <div style={{ fontWeight: 600, color: '#111827' }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 1 }}>
                          BC: {p.barcode || 'N/A'} · Stock: {p.stock_quantity}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, color: '#065f46', fontSize: 13 }}>₱{Number(p.price).toFixed(2)}</div>
                        <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1, textTransform: 'capitalize' }}>{p.unit}</div>
                      </div>
                    </div>
                  ))}
                  <div style={{ padding: '7px 14px', background: '#f9fafb', borderTop: '1px solid #f3f4f6', display: 'flex', gap: 12, fontSize: 10, color: '#9ca3af' }}>
                    <span>↑↓ navigate</span><span>Enter select</span><span>Esc close</span>
                  </div>
                </div>
              )}
            </div>
            <button onClick={handleSearch}
              style={{ padding: '8px 18px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              Search
            </button>
            {search && (
              <button onClick={() => { setSearch(''); setSearchInput(''); setSuggestions([]); setPage(1); }}
                style={{ padding: '8px 14px', background: '#fff', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, cursor: 'pointer', color: '#6b7280' }}>
                Clear
              </button>
            )}
          </div>
        </div>}

        {/* Table */}
        <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead style={{ background: '#f9fafb', borderBottom: '1.5px solid #e5e7eb', position: 'sticky', top: 0, zIndex: 2 }}>
              <tr>
              {['','No.','Name','Category','Brand','Unit','Price','Cost','Stock','Status','Expiry','Actions'].map((h, idx) => {
                  const widths = [32, 40, '20%', '12%', '12%', 60, 70, 70, 60, 80, 90, 'auto'];
                  return (
                    <th key={h} style={{ textAlign: idx === 0 ? 'center' : 'left', padding: '8px 6px', color: '#6b7280', fontWeight: 600, fontSize: 10, whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: '0.04em', background: '#f9fafb', width: widths[idx] }}>{h}</th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr><td colSpan={13} style={{ padding: '3rem', textAlign: 'center', color: '#9ca3af' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}></div>No products found
                </td></tr>
              ) : (productOrder.length === products.length ? productOrder : products).map((p, idx) => {
                const sb = stockBadge(p.stock_status);
                const eb = expiryBadge(p.expiry_status);
                return (
                  <tr key={p.id}
                    draggable
                    onDragStart={e => {
                      prodDragItem.current = idx;
                      e.dataTransfer.effectAllowed = 'move';
                      e.currentTarget.classList.add('inv-row-dragging');
                    }}
                    onDragEnter={e => {
                      e.preventDefault();
                      prodDragOver.current = idx;
                      document.querySelectorAll('.inv-row-dragover').forEach(el => el.classList.remove('inv-row-dragover'));
                      e.currentTarget.classList.add('inv-row-dragover');
                    }}
                    onDragOver={e => e.preventDefault()}
                    onDragEnd={e => {
                      e.currentTarget.classList.remove('inv-row-dragging');
                      document.querySelectorAll('.inv-row-dragover').forEach(el => el.classList.remove('inv-row-dragover'));
                      const from = prodDragItem.current;
                      const to   = prodDragOver.current;
                      if (from === null || to === null || from === to) {
                        prodDragItem.current = null; prodDragOver.current = null; return;
                      }
                      const base  = productOrder.length === products.length ? [...productOrder] : [...products];
                      const [moved] = base.splice(from, 1);
                      base.splice(to, 0, moved);
                      setProductOrder(base);
                      prodDragItem.current = null; prodDragOver.current = null;
                    }}
                    onDrop={e => e.preventDefault()}
                    onClick={() => { if (prodDragItem.current !== null) return; openStock(p); }}
                    style={{ borderBottom: '1px solid #f3f4f6', background: idx % 2 === 0 ? '#fff' : '#fafafa', cursor: 'pointer' }}
                    onMouseEnter={e => { if (!prodDragItem.current) e.currentTarget.style.background = '#f0fdf4'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = idx % 2 === 0 ? '#fff' : '#fafafa'; }}>

                    {/* Drag handle */}
                    <td style={{ padding: '8px 4px', color: '#d1d5db', fontSize: 13, cursor: 'grab', userSelect: 'none', textAlign: 'center' }}
                      title="Drag to reorder">:</td>

                    <td style={{ padding: '8px 6px', color: '#9ca3af', fontWeight: 600, fontSize: 11 }}>{(page - 1) * entries + idx + 1}</td>
                    <td style={{ padding: '8px 6px', fontWeight: 600, color: '#111827', maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.name}>{p.name?.length > 15 ? p.name.slice(0, 15) + '...' : p.name}</td>
                    <td style={{ padding: '8px 6px', color: '#6b7280', fontSize: 11, maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.category_name}>{p.category_name ? (p.category_name.length > 10 ? p.category_name.slice(0, 10) + '...' : p.category_name) : <span style={{ color: '#d1d5db' }}>—</span>}</td>
                    <td style={{ padding: '8px 6px', color: '#374151', maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.brand_name}>{p.brand_name ? (p.brand_name.length > 10 ? p.brand_name.slice(0, 10) + '...' : p.brand_name) : <span style={{ color: '#d1d5db' }}>—</span>}</td>
                    <td style={{ padding: '8px 6px', color: '#6b7280', textTransform: 'capitalize', fontSize: 11 }}>{p.unit}</td>
                    <td style={{ padding: '8px 6px', fontWeight: 600, color: '#065f46', fontSize: 11 }}>₱{Number(p.price).toFixed(2)}</td>
                    <td style={{ padding: '8px 6px', color: '#6b7280', fontSize: 11 }}>₱{Number(p.cost_price).toFixed(2)}</td>
                    <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: p.stock_quantity === 0 ? '#dc2626' : p.stock_quantity <= p.low_stock_alert ? '#d97706' : '#111827' }}>
                        {p.stock_quantity}
                      </span>
                    </td>
                    <td style={{ padding: '8px 6px' }}><Badge label={p.stock_status} bg={sb.bg} color={sb.color} /></td>
                    <td style={{ padding: '8px 6px', fontSize: 10 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ color: p.expiry_status === 'Expired' ? '#dc2626' : '#374151' }}>
                          {p.expiry_date ? new Date(p.expiry_date).toLocaleDateString('en-PH', { year: '2-digit', month: 'numeric', day: 'numeric' }) : <span style={{ color: '#d1d5db' }}>—</span>}
                        </span>
                        {p.expiry_status !== 'OK' && p.expiry_date && <Badge label={p.expiry_status} bg={eb.bg} color={eb.color} />}
                      </div>
                    </td>
                    <td style={{ padding: '8px 6px' }} onClick={e => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {!archivedView && (
                          <button onClick={async () => {
                              await openStock(p);
                              openBatch('in');
                            }}
                            style={{ padding: '3px 8px', border: '1px solid #bfdbfe', borderRadius: 5, fontSize: 10, cursor: 'pointer', background: '#eff6ff', color: '#1d4ed8', fontWeight: 500 }}>
                            Stock
                          </button>
                        )}
                        {!archivedView && (
                          <button onClick={() => openEdit(p)}
                            style={{ padding: '3px 8px', border: '1px solid #d1d5db', borderRadius: 5, fontSize: 10, cursor: 'pointer', background: '#fff', fontWeight: 500 }}>
                            Edit
                          </button>
                        )}
                        <button onClick={() => openArchive(p)}
                          title="Archive product"
                          style={{ padding: '3px 8px', border: '1px solid #fde68a', borderRadius: 5, fontSize: 10, cursor: 'pointer', background: '#fffbeb', color: '#d97706', fontWeight: 500 }}>
                          Arch
                        </button>
                        <button onClick={e => { e.stopPropagation(); setDeleteTarget(p); setDeleteModal(true); }}
                          title="Deactivate product"
                          style={{ padding: '3px 8px', border: '1px solid #fca5a5', borderRadius: 5, fontSize: 10, cursor: 'pointer', background: '#fff', color: '#dc2626', fontWeight: 500 }}>
                          Del
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          </div>
          {/* Pagination */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderTop: '1px solid #f3f4f6', fontSize: 13, color: '#6b7280', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span>Showing {products.length} of {totalCount} entries</span>
              {productOrder.length > 0 && (
                <button onClick={() => setProductOrder([])}
                  title="Reset to default order"
                  style={{ padding: '3px 10px', border: '1px solid #e5e7eb', borderRadius: 6, fontSize: 11, cursor: 'pointer', background: '#fff', color: '#6b7280' }}>
                  ↺ Reset Order
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1}
                style={{ padding: '5px 12px', border: '1px solid #d1d5db', borderRadius: 7, cursor: page===1?'not-allowed':'pointer', background: '#fff', color: '#374151' }}>
                Prev
              </button>
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', maxWidth: 400, scrollbarWidth: 'none' }}>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                <button key={p} onClick={() => setPage(p)}
                  style={{ width: 34, height: 34, borderRadius: 7, border: `1.5px solid ${page===p?'#065f46':'#e5e7eb'}`, background: page===p?'#065f46':'#fff', color: page===p?'#fff':'#374151', fontSize: 13, cursor: 'pointer', fontWeight: page===p?600:400, flexShrink: 0 }}>
                  {p}
                </button>
              ))}
              </div>
              <button onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page===totalPages}
                style={{ padding: '5px 12px', border: '1px solid #d1d5db', borderRadius: 7, cursor: page===totalPages?'not-allowed':'pointer', background: '#fff', color: '#374151' }}>
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* CAMERA SCANNER MODAL */}
      {showScanner && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', borderRadius: 18, width: '100%', maxWidth: 480, overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.3)' }}>
            {/* Header */}
            <div style={{ background: '#065f46', padding: '1rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ color: '#fff', fontSize: 16, fontWeight: 700, margin: 0 }}>Scan Barcode</h2>
              <button onClick={stopScanner}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%', width: 28, height: 28, color: '#fff', fontSize: 14, cursor: 'pointer' }}>x</button>
            </div>

            {/* Camera selector */}
            {cameras.length > 1 && (
              <div style={{ padding: '0.75rem 1.5rem', borderBottom: '1px solid #f3f4f6' }}>
                <select value={selectedCamera}
                  onChange={e => { setSelectedCamera(e.target.value); stopScanner(); setTimeout(startScanner, 200); }}
                  style={{ ...inp, width: '100%' }}>
                  {cameras.map(c => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${c.deviceId.slice(0,8)}`}</option>)}
                </select>
              </div>
            )}

            {/* Video feed */}
            <div style={{ position: 'relative', background: '#000' }}>
              <video ref={videoRef} style={{ width: '100%', height: 300, objectFit: 'cover', display: 'block' }} />

              {/* Scan overlay */}
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <div style={{ width: 240, height: 120, border: '3px solid #10b981', borderRadius: 12, boxShadow: '0 0 0 9999px rgba(0,0,0,0.4)', position: 'relative' }}>
                  {[{top:0,left:0},{top:0,right:0},{bottom:0,left:0},{bottom:0,right:0}].map((pos, i) => (
                    <div key={i} style={{ position: 'absolute', width: 18, height: 18, borderColor: '#10b981', borderStyle: 'solid',
                      borderTopWidth: i < 2 ? 3 : 0, borderBottomWidth: i >= 2 ? 3 : 0,
                      borderLeftWidth: i % 2 === 0 ? 3 : 0, borderRightWidth: i % 2 !== 0 ? 3 : 0, ...pos }} />
                  ))}
                  <div style={{ position: 'absolute', left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, #10b981, transparent)', animation: 'scanline 1.5s linear infinite', top: '50%' }} />
                </div>
              </div>

              {scanning && (
                <div style={{ position: 'absolute', bottom: 10, left: 0, right: 0, textAlign: 'center' }}>
                  <span style={{ background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '4px 14px', borderRadius: 20, fontSize: 12 }}>
                    Point camera at barcode
                  </span>
                </div>
              )}
            </div>

            <div style={{ padding: '1rem 1.5rem', display: 'flex', justifyContent: 'center' }}>
              <button onClick={stopScanner}
                style={{ padding: '9px 28px', border: '1.5px solid #e5e7eb', borderRadius: 9, fontSize: 13, cursor: 'pointer', background: '#fff', color: '#374151', fontWeight: 500 }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {(modal === 'add' || modal === 'edit') && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem' }}
          onClick={e => { if (e.target === e.currentTarget) setModal(null); }}>
          <div data-modal tabIndex={-1} style={{ background: '#fff', borderRadius: 18, padding: '2rem', width: '100%', maxWidth: 580, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 25px 60px rgba(0,0,0,0.2)', outline: 'none' }}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handleSave(); } }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827', marginBottom: '1.5rem' }}>
              {editId ? 'Edit Medicine' : 'Add New Medicine'}
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>

              {/* Barcode with Camera Button */}
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>Barcode <span style={{ color: '#dc2626' }}>*</span></label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={form.barcode} onChange={f('barcode')}
                    onFocus={() => setFormErrors(e => ({ ...e, barcode: '' }))}
                    onKeyDown={e => {
                      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); return; } // prevent lookup trigger
                      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { navField(e); return; }
                    }}
                    autoFocus={!editId}
                    data-nav
                    placeholder="e.g. 4800012345678"
                    style={{ ...inp, flex: 1, fontFamily: 'monospace', borderColor: formErrors.barcode ? '#dc2626' : '#e5e7eb' }} />
                  <button type="button" onClick={startScanner}
                    title="Scan barcode with camera"
                    style={{ padding: '8px 14px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontWeight: 600 }}>
                    Scan
                  </button>
                </div>
                <ErrMsg msg={formErrors.barcode} />
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>
                  {editId ? 'You can update the barcode if it was entered incorrectly' : 'Type barcode manually or click Scan to use camera'}
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>Medicine / Generic Name <span style={{ color: '#dc2626' }}>*</span></label>
                <input value={form.name} onChange={f('name')}
                  onFocus={() => setFormErrors(e => ({ ...e, name: '' }))}
                  onKeyDown={navField} data-nav
                  placeholder="e.g. Paracetamol"
                  style={{ ...inp, width: '100%', borderColor: formErrors.name ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.name} />
              </div>
              <div>
                <label style={lbl}>Brand Name <span style={{ color: '#dc2626' }}>*</span></label>
                <input value={form.brand_name} onChange={f('brand_name')}
                  onFocus={() => setFormErrors(e => ({ ...e, brand_name: '' }))}
                  onKeyDown={navField} data-nav
                  placeholder="e.g. Biogesic"
                  style={{ ...inp, width: '100%', borderColor: formErrors.brand_name ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.brand_name} />
              </div>
              <div>
                <label style={lbl}>Dosage <span style={{ color: '#dc2626' }}>*</span></label>
                <input value={form.dosage} onChange={f('dosage')}
                  onFocus={() => setFormErrors(e => ({ ...e, dosage: '' }))}
                  onKeyDown={navField} data-nav
                  placeholder="e.g. 500mg"
                  style={{ ...inp, width: '100%', borderColor: formErrors.dosage ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.dosage} />
              </div>
              <div>
                <label style={lbl}>Unit</label>
                <input value={form.unit} onChange={f('unit')} placeholder="e.g. tablet" list="unit-options" onKeyDown={navField} data-nav style={{ ...inp, width: '100%' }} />
                <datalist id="unit-options">
                  {UNITS.map(u => <option key={u} value={u} />)}
                </datalist>
              </div>
              <div>
                <label style={lbl}>Selling Price (₱) <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="number" min="0" step="0.01"
                  value={form.price} onChange={e => { const v = e.target.value; if (v !== '' && parseFloat(v) < 0) return; f('price')(e); }}
                  onKeyDown={e => { noNeg(e); if (e.key === 'Tab') navField(e); }}
                  onFocus={() => setFormErrors(e => ({ ...e, price: '' }))}
                  data-nav
                  placeholder="0.00"
                  style={{ ...inp, width: '100%', borderColor: formErrors.price ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.price} />
              </div>
              <div>
                <label style={lbl}>Cost Price (₱) <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="number" min="0" step="0.01"
                  value={form.cost_price} onChange={e => { const v = e.target.value; if (v !== '' && parseFloat(v) < 0) return; f('cost_price')(e); }}
                  onKeyDown={e => { noNeg(e); if (e.key === 'Tab') navField(e); }}
                  onFocus={() => setFormErrors(e => ({ ...e, cost_price: '' }))}
                  data-nav
                  placeholder="0.00"
                  style={{ ...inp, width: '100%', borderColor: formErrors.cost_price ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.cost_price} />
              </div>
              {!editId && (
                <div>
                  <label style={lbl}>Initial Stock Qty <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="number" min="0"
                    value={form.stock_quantity} onChange={e => { const v = e.target.value; if (v !== '' && parseInt(v) < 0) return; f('stock_quantity')(e); }}
                    onKeyDown={e => { noNeg(e); if (e.key === 'Tab') navField(e); }}
                    onFocus={() => setFormErrors(e => ({ ...e, stock_quantity: '' }))}
                    data-nav
                    placeholder="0"
                    style={{ ...inp, width: '100%', borderColor: formErrors.stock_quantity ? '#dc2626' : '#e5e7eb' }} />
                  <ErrMsg msg={formErrors.stock_quantity} />
                </div>
              )}
              <div>
                <label style={lbl}>Low Stock Alert <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="number" min="0"
                  value={form.low_stock_alert} onChange={e => { const v = e.target.value; if (v !== '' && parseInt(v) < 0) return; f('low_stock_alert')(e); }}
                  onKeyDown={e => { noNeg(e); if (e.key === 'Tab') navField(e); }}
                  onFocus={() => setFormErrors(e => ({ ...e, low_stock_alert: '' }))}
                  data-nav
                  placeholder="10"
                  style={{ ...inp, width: '100%', borderColor: formErrors.low_stock_alert ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.low_stock_alert} />
              </div>
              <div>
                <label style={lbl}>Expiry Date</label>
                <input type="date" value={form.expiry_date} onChange={f('expiry_date')}
                  onFocus={() => setFormErrors(e => ({ ...e, expiry_date: '' }))}
                  onKeyDown={navField} data-nav
                  style={{ ...inp, width: '100%', borderColor: formErrors.expiry_date ? '#dc2626' : form.expiry_date && new Date(form.expiry_date) < new Date() ? '#dc2626' : form.expiry_date && new Date(form.expiry_date) <= new Date(Date.now() + 30*24*60*60*1000) ? '#d97706' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.expiry_date} />
                {!formErrors.expiry_date && form.expiry_date && new Date(form.expiry_date) < new Date() && (
                  <div style={{ fontSize: 11, color: '#dc2626', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>This product is already expired! ⚠</div>
                )}
                {form.expiry_date && new Date(form.expiry_date) >= new Date() && new Date(form.expiry_date) <= new Date(Date.now() + 30*24*60*60*1000) && (
                  <div style={{ fontSize: 11, color: '#d97706', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>Expiring within 30 days! ⚠</div>
                )}
              </div>
              <div>
                <label style={lbl}>Mfg Date</label>
                <input type="date" value={form.mfg_date} onChange={f('mfg_date')}
                  onFocus={() => setFormErrors(e => ({ ...e, mfg_date: '' }))}
                  onKeyDown={navField} data-nav
                  style={{ ...inp, width: '100%', borderColor: formErrors.mfg_date ? '#dc2626' : form.mfg_date && form.expiry_date && new Date(form.mfg_date) >= new Date(form.expiry_date) ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={formErrors.mfg_date} />
                {!formErrors.mfg_date && form.mfg_date && form.expiry_date && new Date(form.mfg_date) >= new Date(form.expiry_date) && (
                  <div style={{ fontSize: 11, color: '#dc2626', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>Mfg date must be before expiry date! ⚠</div>
                )}
              </div>
              <div>
                <label style={lbl}>Category</label>
                <input value={form.category_id} onChange={f('category_id')} onKeyDown={navField} data-nav
                  placeholder="e.g. Antibiotics" list="category-options"
                  style={{ ...inp, width: '100%' }} />
                <datalist id="category-options">
                  {categories.map(c => <option key={c.id} value={c.name} />)}
                </datalist>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>Note</label>
                <textarea value={form.note} onChange={f('note')} onKeyDown={navField} data-nav
                  placeholder="e.g. Keep refrigerated, Store below 30°C..."
                  rows={2}
                  style={{ ...inp, width: '100%', resize: 'vertical', minHeight: 52, color: '#111827', fontWeight: 500 }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: '1.75rem', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {[
                  { key: '↑↓', desc: 'Navigate' },
                  { key: 'Ctrl+Enter', desc: 'Save' },
                  { key: 'Esc', desc: 'Close' },
                ].map(sc => (
                  <div key={sc.key} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#9ca3af' }}>
                    <span style={{ background: '#374151', color: '#e5e7eb', padding: '1px 5px', borderRadius: 3, fontWeight: 700, border: '1px solid #4b5563', fontSize: 9 }}>{sc.key}</span>
                    <span>{sc.desc}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setModal(null)}
                  style={{ padding: '9px 22px', border: '1.5px solid #e5e7eb', borderRadius: 9, fontSize: 13, cursor: 'pointer', background: '#fff', color: '#374151', fontWeight: 500 }}>
                  Cancel
                </button>
                <button onClick={handleSave}
                  style={{ padding: '9px 22px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                  {editId ? 'Save Changes' : 'Add Medicine'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STOCK HISTORY MODAL */}
      {modal === 'history' && selectedProduct && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem' }}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.stopPropagation(); if (selectedTx) { setSelectedTx(null); } else { setModal(null); } }
            if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey && !selectedTx && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); openBatch('in'); }
          }}>
          <div style={{ background: '#fff', borderRadius: 18, width: '100%', maxWidth: 860, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 60px rgba(0,0,0,0.2)' }}>

            {/* Header */}
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0 }}>
              <div>
                {selectedTx ? (
                  <button onClick={() => setSelectedTx(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065f46', fontSize: 13, padding: 0, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
                    ← Back to batches
                  </button>
                ) : null}
                <h2 style={{ fontSize: 17, fontWeight: 700, color: '#111827', margin: 0 }}>
                  {selectedTx ? `Batch ${selectedTx.batch_no}` : 'Stock Batches'}
                </h2>
                <p style={{ fontSize: 12, color: '#6b7280', margin: '3px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <strong style={{ color: '#111827' }}>{selectedProduct.name}</strong>
                  {selectedProduct.brand_name && <span>· {selectedProduct.brand_name}</span>}
                  <span>· {selectedProduct.unit}</span>
                  {selectedProduct.barcode && <span style={{ fontFamily: 'monospace', background: '#f3f4f6', padding: '1px 7px', borderRadius: 4, fontSize: 11 }}>{selectedProduct.barcode}</span>}
                  <span style={{ background: '#dcfce7', color: '#16a34a', padding: '1px 8px', borderRadius: 10, fontWeight: 700, fontSize: 11 }}>
                    Stock: {selectedProduct.stock_quantity}
                  </span>
                </p>
                {!selectedTx && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                    {[
                      { key: 'Esc', desc: 'Close' },
                      { key: 'Click row', desc: 'View Detail' },
                    ].map(sc => (
                      <div key={sc.key} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#9ca3af' }}>
                        <span style={{ background: '#374151', color: '#e5e7eb', padding: '1px 5px', borderRadius: 3, fontWeight: 700, border: '1px solid #4b5563', fontSize: 9 }}>{sc.key}</span>
                        <span>{sc.desc}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ flexShrink: 0 }}>
                <button onClick={() => { setModal(null); setSelectedTx(null); }} title="Close (Esc)" style={{ background: '#f3f4f6', border: 'none', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', fontSize: 14, color: '#6b7280' }}>x</button>
              </div>
            </div>

            {/* Content: list or detail */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '1rem 1.5rem' }}>
              {selectedTx ? (
                /* ── Detail card ── */
                <div style={{ background: '#f9fafb', borderRadius: 14, padding: '1.5rem', border: '1px solid #e5e7eb' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 20, color: selectedTx.type === 'in' ? '#065f46' : '#dc2626', background: selectedTx.type === 'in' ? '#dcfce7' : '#fee2e2', padding: '5px 16px', borderRadius: 10 }}>
                      {selectedTx.batch_no}
                    </span>
                    <span style={{ fontSize: 12, color: '#9ca3af' }}>
                      {selectedTx.created_at ? new Date(selectedTx.created_at).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                    {[
                      { label: 'Product', value: selectedProduct.name },
                      { label: 'Barcode', value: selectedProduct.barcode || '—', mono: true },
                      { label: 'Quantity (pcs)', value: `${selectedTx.type === 'in' ? '+' : '-'}${selectedTx.quantity}`, bold: true, color: selectedTx.type === 'in' ? '#16a34a' : '#dc2626' },
                      { label: 'Unit', value: selectedProduct.unit || '—', capitalize: true },
                      { label: 'Mfg Date', value: selectedTx.mfg_date ? selectedTx.mfg_date.slice(0,10) : '—' },
                      { label: 'Expiration Date', value: selectedTx.expiry_date ? selectedTx.expiry_date.slice(0,10) : '—' },
                      { label: 'Created At', value: selectedTx.created_at ? new Date(selectedTx.created_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }) : '—' },
                      { label: 'By', value: selectedTx.user_name || '—' },
                      { label: 'Reason / Note', value: selectedTx.reason || '—', full: true },
                    ].map(({ label, value, mono, bold, color, capitalize, full }) => (
                      <div key={label} style={{ background: '#fff', borderRadius: 8, padding: '0.7rem 0.9rem', border: '1px solid #e5e7eb', gridColumn: full ? '1 / -1' : 'auto' }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{label}</div>
                        <div style={{ fontSize: 14, fontWeight: bold ? 700 : 500, color: color || '#111827', fontFamily: mono ? 'monospace' : 'inherit', textTransform: capitalize ? 'capitalize' : 'none' }}>{value}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : historyLoading ? (
                <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>Loading...</div>
              ) : stockHistory.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>
                  <div style={{ fontSize: 36, marginBottom: 8 }}></div>
                  No batch transactions yet
                </div>
              ) : (
                /* ── Full batch table ── */
                (() => {
                  // Separate inbound batches and outbound transactions
                  const inbounds  = [...stockHistory]
                    .filter(m => m.type === 'in' || m.type === 'void_return')
                    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

                  const outbounds = [...stockHistory]
                    .filter(m => m.type === 'out' || m.type === 'sale')
                    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

                  // FIFO: distribute outbound qty across inbound batches oldest-first
                  // Each inbound batch gets _outbound (deducted) and _balance (remaining)
                  let remaining = outbounds.reduce((s, m) => s + m.quantity, 0);
                  const batches = inbounds.map((m, i) => {
                    const inboundQty = m.quantity;
                    const used = Math.min(remaining, inboundQty);
                    remaining = Math.max(0, remaining - used);
                    return {
                      ...m,
                      _batchNo:  `Batch-${String(i + 1).padStart(3, '0')}`,
                      _inbound:  inboundQty,
                      _outbound: used,
                      _balance:  inboundQty - used,
                    };
                  });

                  // Show oldest first — Batch-001 at top, Batch-002 below, etc.
                  // Apply custom drag order if set
                  let display = [...batches];
                  if (batchOrder.length === display.length) {
                    display = batchOrder.map(id => display.find(b => b.id === id)).filter(Boolean);
                  }

                  const totalInbound  = batches.reduce((s, b) => s + b._inbound,  0);
                  const totalOutbound = batches.reduce((s, b) => s + b._outbound, 0);
                  const totalBalance  = batches.reduce((s, b) => s + b._balance,  0);

                  // Separate active vs expired totals
                  const today = new Date(); today.setHours(0,0,0,0);
                  const activeBatches  = batches.filter(b => !b.expiry_date || new Date(b.expiry_date) >= today);
                  const expiredBatches = batches.filter(b => b.expiry_date && new Date(b.expiry_date) < today);
                  const activeBalance  = activeBatches.reduce((s, b) => s + b._balance, 0);
                  const expiredBalance = expiredBatches.reduce((s, b) => s + b._balance, 0);

                  // Sort by expiry date — soonest (nearest) first, no-expiry last
                  display = display.sort((a, b) => {
                    if (!a.expiry_date && !b.expiry_date) return 0;
                    if (!a.expiry_date) return 1;
                    if (!b.expiry_date) return -1;
                    return new Date(a.expiry_date) - new Date(b.expiry_date);
                  });

                  // Apply batch filter
                  if (batchFilter === 'active')  display = display.filter(b => !b.expiry_date || new Date(b.expiry_date) >= today);
                  if (batchFilter === 'expired') display = display.filter(b => b.expiry_date && new Date(b.expiry_date) < today);

                  // Apply batch search
                  if (batchSearch.trim()) {
                    const q = batchSearch.trim().toLowerCase();
                    display = display.filter(b =>
                      (b._batchNo || '').toLowerCase().includes(q) ||
                      (b.batch_no || '').toLowerCase().includes(q) ||
                      (b.expiry_date || '').includes(q) ||
                      (b.reason || '').toLowerCase().includes(q) ||
                      (b.user_name || '').toLowerCase().includes(q)
                    );
                  }

                  // Pagination
                  const batchTotalPages = Math.max(1, Math.ceil(display.length / batchPerPage));
                  const safePage        = Math.min(batchPage, batchTotalPages);
                  const paginated       = display.slice((safePage - 1) * batchPerPage, safePage * batchPerPage);

                  return (
                    <div>
                      {/* Controls row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                        {/* Left: Show + Filter */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#6b7280' }}>
                          <span>Show</span>
                          <select value={batchPerPage} onChange={e => { setBatchPerPage(Number(e.target.value)); setBatchPage(1); }}
                            style={{ padding: '5px 8px', border: '1.5px solid #e5e7eb', borderRadius: 6, fontSize: 13, cursor: 'pointer', color: '#374151' }}>
                            {[10, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                          <span>entries</span>
                          <select value={batchFilter} onChange={e => { setBatchFilter(e.target.value); setBatchPage(1); }}
                            style={{ padding: '5px 10px', border: '1.5px solid', borderRadius: 6, fontSize: 12, cursor: 'pointer', fontWeight: 500,
                              background: batchFilter === 'expired' ? '#fff5f5' : batchFilter === 'active' ? '#f0fdf4' : '#fff',
                              borderColor: batchFilter === 'expired' ? '#fca5a5' : batchFilter === 'active' ? '#86efac' : '#e5e7eb',
                              color: batchFilter === 'expired' ? '#dc2626' : batchFilter === 'active' ? '#16a34a' : '#374151',
                            }}>
                            <option value="all">All Batches ({batches.length})</option>
                            <option value="active"> Active ({activeBatches.length})</option>
                            <option value="expired">! Expired ({expiredBatches.length})</option>
                          </select>
                        </div>
                        {/* Right: Search bar + Add Batch */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ position: 'relative' }}>
                            <input
                              value={batchSearch}
                              onChange={e => { setBatchSearch(e.target.value); setBatchPage(1); }}
                              placeholder="Search batch, date, reason..."
                              style={{ padding: '7px 32px 7px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, color: '#374151', width: 240, outline: 'none', fontFamily: 'inherit' }}
                            />
                            {batchSearch && (
                              <button onClick={() => { setBatchSearch(''); setBatchPage(1); }}
                                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', fontSize: 13, color: '#9ca3af', cursor: 'pointer', lineHeight: 1 }}>x</button>
                            )}
                          </div>
                          {!selectedTx && (
                            <button onClick={() => openBatch('in')}
                              style={{ padding: '7px 18px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                               Add Batch
                              <span style={{ opacity: 0.6, fontSize: 10, background: 'rgba(255,255,255,0.2)', padding: '1px 5px', borderRadius: 3 }}>A</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '380px' }}
                        onMouseEnter={e => { e.currentTarget.style.overflowY = 'auto'; }}
                      >
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 700 }}>
                          <thead style={{ position: 'sticky', top: 0, background: '#f9fafb', zIndex: 2 }}>
                            <tr>
                              {['#', 'Batch No.', 'Mfg Date', 'Expiry Date', 'Created At', 'Inbound', 'Outbound', 'Balance', 'By', 'Status'].map(h => (
                                <th key={h} style={{ textAlign: ['Inbound','Outbound','Balance'].includes(h) ? 'right' : 'left', padding: '9px 12px', color: '#6b7280', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1.5px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {paginated.map((m, i) => {
                              const rowNum   = (safePage - 1) * batchPerPage + i + 1;
                              const depleted = m._balance === 0;
                              const globalIdx = display.findIndex(b => b.id === m.id);

                              // Expiry status
                              const today = new Date(); today.setHours(0,0,0,0);
                              const expDate = m.expiry_date ? new Date(m.expiry_date) : null;
                              const daysLeft = expDate ? Math.ceil((expDate - today) / (1000*60*60*24)) : null;
                              const isExpired     = daysLeft !== null && daysLeft < 0;
                              const isExpiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;

                              // Row background priority: expired > depleted > normal
                              const rowBg = isExpired ? '#fff5f5' : depleted ? '#fef9f9' : i % 2 === 0 ? '#fff' : '#fafafa';

                              // Status badge config
                              const statusLabel = isExpired ? 'Expired' : isExpiringSoon ? 'Expiring Soon' : depleted ? 'Depleted' : 'Active';
                              const statusStyle = isExpired
                                ? { bg: '#fee2e2', color: '#dc2626' }
                                : isExpiringSoon
                                ? { bg: '#fef3c7', color: '#d97706' }
                                : depleted
                                ? { bg: '#fee2e2', color: '#dc2626' }
                                : { bg: '#dcfce7', color: '#16a34a' };

                              return (
                                <tr key={m.id || i}
                                  onClick={() => setSelectedTx({ ...m, batch_no: m._batchNo })}
                                  style={{ borderBottom: '1px solid #f3f4f6', background: rowBg, cursor: 'pointer' }}
                                  onMouseEnter={e => e.currentTarget.style.background = '#f0fdf4'}
                                  onMouseLeave={e => e.currentTarget.style.background = rowBg}>
                                  <td style={{ padding: '9px 12px', color: '#9ca3af', fontSize: 12 }}>{rowNum}</td>
                                  <td style={{ padding: '9px 12px' }}>
                                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12, color: '#065f46', background: '#dcfce7', padding: '2px 9px', borderRadius: 6, whiteSpace: 'nowrap', display: 'inline-block' }}>
                                      {m._batchNo}
                                    </span>
                                  </td>
                                  {/* Mfg Date */}
                                  <td style={{ padding: '9px 12px', color: '#374151', fontSize: 12, whiteSpace: 'nowrap' }}>
                                    {m.mfg_date ? m.mfg_date.slice(0,10) : <span style={{ color: '#d1d5db' }}>—</span>}
                                  </td>
                                  {/* Expiry Date */}
                                  <td style={{ padding: '9px 12px', fontSize: 12, whiteSpace: 'nowrap' }}>
                                    {m.expiry_date ? (
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <span style={{ color: isExpired ? '#dc2626' : isExpiringSoon ? '#d97706' : '#374151', fontWeight: isExpired || isExpiringSoon ? 700 : 400 }}>
                                          {m.expiry_date.slice(0,10)}
                                        </span>
                                        {isExpired && (
                                          <span style={{ fontSize: 10, color: '#dc2626', fontWeight: 600 }}>
                                            ! Expired {Math.abs(daysLeft)}d ago
                                          </span>
                                        )}
                                        {isExpiringSoon && (
                                          <span style={{ fontSize: 10, color: '#d97706', fontWeight: 600 }}>
                                             {daysLeft === 0 ? 'Expires today!' : `${daysLeft}d left`}
                                          </span>
                                        )}
                                      </div>
                                    ) : <span style={{ color: '#d1d5db' }}>—</span>}
                                  </td>
                                  <td style={{ padding: '9px 12px', color: '#374151', fontSize: 12, whiteSpace: 'nowrap' }}>
                                    {m.created_at ? new Date(m.created_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }) : '—'}
                                  </td>
                                  <td style={{ padding: '9px 12px', fontWeight: 700, color: '#16a34a', fontSize: 13, textAlign: 'right' }}>+{m._inbound}</td>
                                  <td style={{ padding: '9px 12px', fontWeight: 700, color: m._outbound > 0 ? '#dc2626' : '#d1d5db', fontSize: 13, textAlign: 'right' }}>
                                    {m._outbound > 0 ? `-${m._outbound}` : '—'}
                                  </td>
                                  <td style={{ padding: '9px 12px', fontWeight: 700, color: depleted ? '#dc2626' : '#111827', fontSize: 13, textAlign: 'right' }}>{m._balance}</td>
                                  <td style={{ padding: '9px 12px', color: '#9ca3af', fontSize: 12 }}>{m.user_name || '—'}</td>
                                  <td style={{ padding: '9px 12px' }}>
                                    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: statusStyle.bg, color: statusStyle.color, whiteSpace: 'nowrap' }}>
                                      {statusLabel}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            {/* Active view — show active summary + grand total */}
                            {batchFilter === 'active' && (<>
                              <tr style={{ background: '#f6fffe', borderTop: '1.5px solid #d1fae5' }}>
                                <td colSpan={4} style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: '#374151' }}>Total</td>
                                <td style={{ padding: '9px 12px', fontWeight: 700, color: '#16a34a', fontSize: 13, textAlign: 'right' }}>+{activeBatches.reduce((s,b)=>s+b._inbound,0)}</td>
                                <td style={{ padding: '9px 12px', fontWeight: 700, color: activeBatches.reduce((s,b)=>s+b._outbound,0)>0?'#dc2626':'#d1d5db', fontSize: 13, textAlign: 'right' }}>
                                  {activeBatches.reduce((s,b)=>s+b._outbound,0)>0?`-${activeBatches.reduce((s,b)=>s+b._outbound,0)}`:'—'}
                                </td>
                                <td style={{ padding: '9px 12px', fontWeight: 800, fontSize: 14, textAlign: 'right', color: '#065f46' }}>{activeBalance}</td>
                                <td colSpan={2} />
                              </tr>
                            </>)}

                            {/* Expired view — show expired summary only */}
                            {batchFilter === 'expired' && (<>
                              <tr style={{ background: '#fff5f5', borderTop: '2px solid #fecaca' }}>
                                <td colSpan={4} style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: '#dc2626' }}>Total (Expired)</td>
                                <td style={{ padding: '9px 12px', fontWeight: 700, color: '#dc2626', fontSize: 13, textAlign: 'right', opacity: 0.7 }}>+{expiredBatches.reduce((s,b)=>s+b._inbound,0)}</td>
                                <td style={{ padding: '9px 12px', fontWeight: 700, color: '#dc2626', fontSize: 13, textAlign: 'right', opacity: 0.7 }}>
                                  {expiredBatches.reduce((s,b)=>s+b._outbound,0)>0?`-${expiredBatches.reduce((s,b)=>s+b._outbound,0)}`:'—'}
                                </td>
                                <td style={{ padding: '9px 12px', fontWeight: 800, fontSize: 14, textAlign: 'right', color: '#dc2626', textDecoration: 'line-through', opacity: 0.7 }}>{expiredBalance}</td>
                                <td colSpan={2} />
                              </tr>
                            </>)}

                            {/* All view — active row + expired row + grand total */}
                            {batchFilter === 'all' && (<>
                              <tr style={{ background: '#f0fdf4', borderTop: '2px solid #86efac' }}>
                                <td colSpan={4} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#16a34a', letterSpacing: '0.05em' }}>
                                   ACTIVE STOCK ({activeBatches.length} batch{activeBatches.length!==1?'es':''})
                                </td>
                                <td style={{ padding: '8px 12px', fontWeight: 700, color: '#16a34a', fontSize: 13, textAlign: 'right' }}>+{activeBatches.reduce((s,b)=>s+b._inbound,0)}</td>
                                <td style={{ padding: '8px 12px', fontWeight: 700, color: activeBatches.reduce((s,b)=>s+b._outbound,0)>0?'#dc2626':'#d1d5db', fontSize: 13, textAlign: 'right' }}>
                                  {activeBatches.reduce((s,b)=>s+b._outbound,0)>0?`-${activeBatches.reduce((s,b)=>s+b._outbound,0)}`:'—'}
                                </td>
                                <td style={{ padding: '8px 12px', fontWeight: 800, fontSize: 14, textAlign: 'right', color: '#065f46', background: '#dcfce7', borderRadius: 6 }}>{activeBalance}</td>
                                <td colSpan={2} />
                              </tr>
                              {expiredBatches.length > 0 && (
                                <tr style={{ background: '#fff5f5', borderTop: '1px solid #fecaca' }}>
                                  <td colSpan={4} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#dc2626', letterSpacing: '0.05em' }}>
                                    ! EXPIRED ({expiredBatches.length} batch{expiredBatches.length!==1?'es':''}) — NOT counted in Stock Qty
                                  </td>
                                  <td style={{ padding: '8px 12px', fontWeight: 700, color: '#dc2626', fontSize: 13, textAlign: 'right', opacity: 0.6 }}>+{expiredBatches.reduce((s,b)=>s+b._inbound,0)}</td>
                                  <td style={{ padding: '8px 12px', fontWeight: 700, color: '#dc2626', fontSize: 13, textAlign: 'right', opacity: 0.6 }}>
                                    {expiredBatches.reduce((s,b)=>s+b._outbound,0)>0?`-${expiredBatches.reduce((s,b)=>s+b._outbound,0)}`:'—'}
                                  </td>
                                  <td style={{ padding: '8px 12px', fontWeight: 800, fontSize: 14, textAlign: 'right', color: '#dc2626', background: '#fee2e2', borderRadius: 6, textDecoration: 'line-through', opacity: 0.7 }}>{expiredBalance}</td>
                                  <td colSpan={2} />
                                </tr>
                              )}
                              <tr style={{ background: '#f8fafc', borderTop: '2.5px solid #065f46' }}>
                                <td colSpan={4} style={{ padding: '10px 12px', fontSize: 12, fontWeight: 800, color: '#065f46', letterSpacing: '0.05em' }}>TOTAL (ALL BATCHES)</td>
                                <td style={{ padding: '10px 12px', fontWeight: 800, color: '#16a34a', fontSize: 14, textAlign: 'right' }}>+{totalInbound}</td>
                                <td style={{ padding: '10px 12px', fontWeight: 800, color: totalOutbound>0?'#dc2626':'#d1d5db', fontSize: 14, textAlign: 'right' }}>
                                  {totalOutbound>0?`-${totalOutbound}`:'—'}
                                </td>
                                <td style={{ padding: '10px 12px', fontWeight: 800, fontSize: 15, textAlign: 'right', color: totalBalance>0?'#065f46':'#dc2626', background: totalBalance>0?'#dcfce7':'#fee2e2', borderRadius: 6 }}>{totalBalance}</td>
                                <td colSpan={2} />
                              </tr>
                            </>)}
                          </tfoot>
                        </table>
                      </div>

                      {/* Pagination footer */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 13, color: '#6b7280' }}>
                        <span>
                          Showing {display.length === 0 ? 0 : (safePage - 1) * batchPerPage + 1}–{Math.min(safePage * batchPerPage, display.length)} of {display.length} {display.length === 1 ? 'entry' : 'entries'}
                        </span>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={() => setBatchPage(p => Math.max(1, p - 1))} disabled={safePage === 1}
                            style={{ padding: '5px 12px', border: '1.5px solid #e5e7eb', borderRadius: 6, fontSize: 12, cursor: safePage === 1 ? 'not-allowed' : 'pointer', background: safePage === 1 ? '#f9fafb' : '#fff', color: safePage === 1 ? '#d1d5db' : '#374151', fontWeight: 500 }}>
                            Prev
                          </button>
                          {Array.from({ length: batchTotalPages }, (_, i) => i + 1).map(p => (
                            <button key={p} onClick={() => setBatchPage(p)}
                              style={{ padding: '5px 10px', border: '1.5px solid', borderRadius: 6, fontSize: 12, cursor: 'pointer', fontWeight: 600, borderColor: p === safePage ? '#065f46' : '#e5e7eb', background: p === safePage ? '#065f46' : '#fff', color: p === safePage ? '#fff' : '#374151' }}>
                              {p}
                            </button>
                          ))}
                          <button onClick={() => setBatchPage(p => Math.min(batchTotalPages, p + 1))} disabled={safePage === batchTotalPages}
                            style={{ padding: '5px 12px', border: '1.5px solid #e5e7eb', borderRadius: 6, fontSize: 12, cursor: safePage === batchTotalPages ? 'not-allowed' : 'pointer', background: safePage === batchTotalPages ? '#f9fafb' : '#fff', color: safePage === batchTotalPages ? '#d1d5db' : '#374151', fontWeight: 500 }}>
                            Next
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>


          </div>
        </div>
      )}

      {/* ADD BATCH MODAL */}
      {modal === 'batch' && selectedProduct && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.stopPropagation(); setModal(null); setBatchErrors({}); }
            if (e.key === 'Enter' && !e.shiftKey && document.activeElement?.tagName !== 'SELECT') { e.preventDefault(); handleBatch(); }
          }}>
          <div data-modal style={{ background: '#fff', borderRadius: 18, padding: '2rem', width: '100%', maxWidth: 440, boxShadow: '0 25px 60px rgba(0,0,0,0.2)', position: 'relative' }}>

            {/* x close button top-right */}
            <button onClick={() => { setModal(null); setBatchErrors({}); }}
              title="Close (Esc)"
              style={{ position: 'absolute', top: 16, right: 16, background: '#f3f4f6', border: 'none', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', fontSize: 14, color: '#6b7280', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>
              x
            </button>

            {/* Header */}
            <div style={{ marginBottom: '1.5rem', paddingRight: 36 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 18, color: batchForm.type === 'in' ? '#065f46' : '#dc2626', background: batchForm.type === 'in' ? '#dcfce7' : '#fee2e2', padding: '3px 12px', borderRadius: 8 }}>
                  {batchForm.batch_no}
                </span>
                <span style={{ fontSize: 12, color: '#9ca3af', fontWeight: 500 }}>{batchForm.type === 'in' ? ' Inbound' : ' Outbound'}</span>
              </div>
              <p style={{ fontSize: 12, color: '#6b7280', margin: 0 }}>{selectedProduct.name}{selectedProduct.brand_name ? ` · ${selectedProduct.brand_name}` : ''}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 6 }}>
                {[
                  { key: 'Enter', desc: 'Confirm' },
                  { key: '↑↓', desc: 'Navigate' },
                  { key: 'Esc', desc: 'Back' },
                ].map(sc => (
                  <div key={sc.key} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#9ca3af' }}>
                    <span style={{ background: '#374151', color: '#e5e7eb', padding: '1px 5px', borderRadius: 3, fontWeight: 700, border: '1px solid #4b5563', fontSize: 9 }}>{sc.key}</span>
                    <span>{sc.desc}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Quantity */}
              <div>
                <label style={lbl}>Quantity (pcs) <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="number" min="1" autoFocus
                  value={batchForm.quantity}
                  onChange={e => { const v = e.target.value; if (v !== '' && parseInt(v) < 0) return; setBatchForm(p => ({ ...p, quantity: v })); setBatchErrors({}); }}
                  onKeyDown={e => { noNeg(e); if (e.key === 'Enter') { e.preventDefault(); handleBatch(); } if (e.key === 'Tab') navField(e); }}
                  placeholder="e.g. 100"
                  data-nav
                  style={{ ...inp, width: '100%', borderColor: batchErrors.quantity ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={batchErrors.quantity} />
              </div>

              {/* Expiration Date — required */}
              <div>
                <label style={lbl}>Expiration Date <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="date"
                  value={batchForm.expiry_date}
                  onChange={e => { setBatchForm(p => ({ ...p, expiry_date: e.target.value })); setBatchErrors(b => ({ ...b, expiry_date: '' })); }}
                  onKeyDown={navField} data-nav
                  style={{ ...inp, width: '100%', borderColor: batchErrors.expiry_date ? '#dc2626' : batchForm.expiry_date && new Date(batchForm.expiry_date) < new Date() ? '#dc2626' : batchForm.expiry_date && new Date(batchForm.expiry_date) <= new Date(Date.now()+30*24*60*60*1000) ? '#d97706' : '#e5e7eb' }} />
                <ErrMsg msg={batchErrors.expiry_date} />
                {!batchErrors.expiry_date && batchForm.expiry_date && new Date(batchForm.expiry_date) < new Date() && (
                  <div style={{ fontSize: 11, color: '#dc2626', marginTop: 3 }}>This batch is already expired! ⚠</div>
                )}
                {!batchErrors.expiry_date && batchForm.expiry_date && new Date(batchForm.expiry_date) >= new Date() && new Date(batchForm.expiry_date) <= new Date(Date.now()+30*24*60*60*1000) && (
                  <div style={{ fontSize: 11, color: '#d97706', marginTop: 3 }}>Expiring within 30 days! ⚠</div>
                )}
              </div>

              {/* Created At — read-only, auto today */}
              <div>
                <label style={lbl}>Mfg Date <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="date"
                  value={batchForm.mfg_date}
                  onChange={e => { setBatchForm(p => ({ ...p, mfg_date: e.target.value })); setBatchErrors(b => ({ ...b, mfg_date: '' })); }}
                  onKeyDown={navField} data-nav
                  style={{ ...inp, width: '100%', borderColor: batchErrors.mfg_date ? '#dc2626' : '#e5e7eb' }} />
                <ErrMsg msg={batchErrors.mfg_date} />
                {batchForm.mfg_date && batchForm.expiry_date && new Date(batchForm.mfg_date) > new Date(batchForm.expiry_date) && (
                  <div style={{ fontSize: 11, color: '#dc2626', marginTop: 3 }}>⚠ Mfg date is after expiry date!</div>
                )}
              </div>

              {/* Created At */}
              <div>
                <label style={lbl}>Created At</label>
                <div style={{ ...inp, background: '#f9fafb', color: '#6b7280', fontSize: 13, display: 'flex', alignItems: 'center' }}>
                  {new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })}
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: '#d1d5db' }}>auto</span>
                </div>
              </div>

              {/* Reason */}
              <div>
                <label style={lbl}>{batchForm.type === 'in' ? 'Reason / Supplier Note' : 'Reason for Stock Out'}</label>
                <input
                  value={batchForm.reason}
                  onChange={e => setBatchForm(p => ({ ...p, reason: e.target.value }))}
                  placeholder={batchForm.type === 'in' ? 'e.g. Delivery from supplier' : 'e.g. Damaged / Expired'}
                  onKeyDown={navField} data-nav
                  style={{ ...inp, width: '100%' }} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: '1.75rem', justifyContent: 'flex-end' }}>
              <button onClick={handleBatch}
                style={{ padding: '9px 22px', background: batchForm.type === 'in' ? '#065f46' : '#dc2626', color: '#fff', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                {batchForm.type === 'in' ? ' Confirm Inbound' : ' Confirm Outbound'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scanline animation */}
      <style>{`
        @keyframes scanline {
          0%   { top: 10%; }
          50%  { top: 85%; }
          100% { top: 10%; }
        }
      `}</style>

      {/* ARCHIVE{/* ARCHIVE MODAL */}
      {archiveModal && archiveTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001, padding: '1rem' }}
          onKeyDown={e => { if (e.key === 'Escape') { setArchiveModal(false); } if (e.key === 'Enter') handleArchive(); }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: '2rem', width: '100%', maxWidth: 420, boxShadow: '0 25px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ fontSize: 17, fontWeight: 700, color: '#111827', margin: 0 }}> Archive Product</h2>
                <p style={{ fontSize: 12, color: '#6b7280', margin: '4px 0 0' }}>{archiveTarget.name} · {archiveTarget.brand_name}</p>
              </div>
              <button onClick={() => setArchiveModal(false)} style={{ background: '#f3f4f6', border: 'none', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', fontSize: 14, color: '#6b7280' }}>x</button>
            </div>
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', marginBottom: '1rem', fontSize: 12, color: '#92400e' }}>
              ! Archiving preserves all data and transaction history. The product will be hidden from the active inventory and POS but can be restored anytime.
            </div>
            <div>
              <label style={lbl}>Archive Reason <span style={{ color: '#dc2626' }}>*</span></label>
              <input autoFocus value={archiveReason} onChange={e => setArchiveReason(e.target.value)}
                placeholder="e.g. Discontinued, replaced by new product..."
                style={{ ...inp, width: '100%' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.5rem' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                {[{ key: 'Enter', desc: 'Confirm' }, { key: 'Esc', desc: 'Cancel' }].map(sc => (
                  <div key={sc.key} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#9ca3af' }}>
                    <span style={{ background: '#374151', color: '#e5e7eb', padding: '1px 5px', borderRadius: 3, fontWeight: 700, border: '1px solid #4b5563', fontSize: 9 }}>{sc.key}</span>
                    <span>{sc.desc}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setArchiveModal(false)} style={{ padding: '9px 20px', border: '1.5px solid #e5e7eb', borderRadius: 9, fontSize: 13, cursor: 'pointer', background: '#fff', color: '#374151' }}>Cancel</button>
                <button onClick={handleArchive} style={{ padding: '9px 20px', background: '#d97706', color: '#fff', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Confirm Archive</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ── */}
      {deleteModal && deleteTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '1rem' }}
          onClick={e => { if (e.target === e.currentTarget) { setDeleteModal(false); setDeleteTarget(null); } }}
          onKeyDown={e => { if (e.key === 'Escape') { setDeleteModal(false); setDeleteTarget(null); } if (e.key === 'Enter') { e.preventDefault(); confirmDelete(); } }}>
          <div tabIndex={-1} style={{ background: '#fff', borderRadius: 20, padding: '2.5rem 2rem', width: '100%', maxWidth: 380, textAlign: 'center', boxShadow: '0 25px 60px rgba(0,0,0,0.25)', outline: 'none' }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#111827', margin: '0 0 0.5rem' }}>Are you sure?</h2>
            <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 0.25rem' }}>
              This action will delete <strong style={{ color: '#111827' }}>{deleteTarget.name}</strong>.
            </p>
            <p style={{ fontSize: 12, color: '#9ca3af', margin: '0 0 1.5rem' }}>
              The product will be hidden from the interface but kept in the database. You can restore it anytime.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button onClick={() => { setDeleteModal(false); setDeleteTarget(null); }}
                style={{ flex: 1, padding: '11px 0', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                Cancel
              </button>
              <button onClick={confirmDelete} autoFocus
                style={{ flex: 1, padding: '11px 0', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                Yes, delete it
              </button>
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 12 }}>
              {[{ key: 'Enter', desc: 'Confirm delete' }, { key: 'Esc', desc: 'Cancel' }].map(sc => (
                <div key={sc.key} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#9ca3af' }}>
                  <span style={{ background: '#374151', color: '#e5e7eb', padding: '1px 5px', borderRadius: 3, fontWeight: 700, border: '1px solid #4b5563', fontSize: 9 }}>{sc.key}</span>
                  <span>{sc.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </Layout>
  );
}