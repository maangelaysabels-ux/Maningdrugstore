import { useState, useRef, useEffect } from 'react';
import api from '../utils/api';
import Layout from '../components/Layout';
import toast from 'react-hot-toast';
import { BrowserMultiFormatReader } from '@zxing/browser';

export default function POS() {
  const [cart, setCart]               = useState([]);
  const [search, setSearch]           = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [selectedCartIdx, setSelectedCartIdx]         = useState(-1);
  const [discount, setDiscount]       = useState(0);
  const [amountPaid, setAmtPaid]      = useState('');
  const [receipt, setReceipt]         = useState(null);
  const [loading, setLoading]         = useState(false);
  
  // Quantity Modal State
  const [pendingProduct, setPendingProduct] = useState(null);
  const [qtyInput, setQtyInput]             = useState('1');

  // ── Parked Transactions (Hold/Resume) ──
  const [parkedTxns, setParkedTxns] = useState([]); // max 3 slots
  const MAX_PARK_SLOTS = 2;

  // ── Change Due Popup (shown after completing sale) ──
  // eslint-disable-next-line no-unused-vars
  const [changePopup, setChangePopup] = useState(null); // { change, receiptData }

  const searchRef = useRef(null);
  const amountPaidRef = useRef(null);
  const cartContainerRef = useRef(null);
  const qtyInputRef = useRef(null);

  // ── Camera Scanner State ──
  const [showScanner, setShowScanner]         = useState(false);
  // eslint-disable-next-line no-unused-vars
  const [scanning, setScanning]               = useState(false);
  // eslint-disable-next-line no-unused-vars
  const [cameras, setCameras]                 = useState([]);
  const [selectedCamera, setSelectedCamera]   = useState('');
  const [showVoidScanner, setShowVoidScanner] = useState(false);
  const videoRef        = useRef(null);
  const readerRef       = useRef(null);
  const controlsRef     = useRef(null);
  const voidVideoRef    = useRef(null);
  const voidReaderRef   = useRef(null);
  const voidControlsRef = useRef(null);

  const total    = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const finalAmt = total - parseFloat(discount || 0);
  const change   = parseFloat(amountPaid || 0) - finalAmt;

  // Helper to block negative sign and scientific notation 'e' in number inputs
  const preventMinus = (e) => {
    if (e.key === '-' || e.key === 'e' || e.key === 'E' || e.key === '+') {
      e.preventDefault();
    }
  };

  // Auto-select cart item when items are added/removed
  useEffect(() => {
    if (cart.length > 0 && selectedCartIdx === -1) {
      setSelectedCartIdx(cart.length - 1);
    } else if (cart.length === 0) {
      setSelectedCartIdx(-1);
    } else if (selectedCartIdx >= cart.length) {
      setSelectedCartIdx(cart.length - 1);
    }
  }, [cart, selectedCartIdx]);

  // Focus and select quantity input when modal opens
  useEffect(() => {
    if (pendingProduct) {
      setTimeout(() => {
        if (qtyInputRef.current) {
          qtyInputRef.current.focus();
          qtyInputRef.current.select();
        }
      }, 50);
    }
  }, [pendingProduct]);

  // Open quantity prompt instead of adding directly
  const handleProductSelected = (data) => {
    if (data.stock_quantity === 0) { toast.error('Out of stock!'); return; }

    // Expiry check
    if (data.expiry_date) {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const expDate = new Date(data.expiry_date);
      const daysLeft = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));

      if (daysLeft < 0) {
        toast.error(
          `${data.name} is EXPIRED (${Math.abs(daysLeft)}d ago). Cannot add to cart.`,
          { duration: 4000, style: { background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', fontWeight: 600 } }
        );
        setSearch('');
        setSuggestions([]);
        return;
      }

      if (daysLeft <= 30) {
        toast(
          `${data.name} expires in ${daysLeft === 0 ? 'TODAY' : `${daysLeft} day(s)`}. Proceed with caution.`,
          { duration: 4000, style: { background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a', fontWeight: 600 } }
        );
      }
    }

    setPendingProduct(data);
    setQtyInput('1');
  };

  const confirmAddProduct = (e) => {
    if (e) e.preventDefault();
    if (!pendingProduct) return;

    const parsedQty = parseInt(qtyInput);
    if (isNaN(parsedQty) || parsedQty <= 0) {
      toast.error('Please enter a valid quantity');
      return;
    }

    if (parsedQty > pendingProduct.stock_quantity) {
      toast.error(`Not enough stock. Available: ${pendingProduct.stock_quantity}`);
      return;
    }

    setCart(prev => {
      const idx = prev.findIndex(i => i.id === pendingProduct.id);
      if (idx >= 0) {
        const updated = [...prev];
        if (updated[idx].qty + parsedQty > pendingProduct.stock_quantity) { 
          toast.error(`Not enough stock. Available: ${pendingProduct.stock_quantity}`); 
          return prev; 
        }
        updated[idx] = { ...updated[idx], qty: updated[idx].qty + parsedQty };
        setSelectedCartIdx(idx);
        return updated;
      }
      setSelectedCartIdx(prev.length);
      return [...prev, { ...pendingProduct, qty: parsedQty }];
    });

    toast.success(`${pendingProduct.name} added (Qty: ${parsedQty})`);
    
    // Close modal, clear search suggestions
    setPendingProduct(null);
    setSearch('');
    setSuggestions([]);
    setActiveSuggestionIdx(-1);
    
    // Return focus to search bar
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  const handleKeyDown = async e => {
    // Navigate suggestions using keys inside search input
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveSuggestionIdx(prev => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveSuggestionIdx(prev => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (activeSuggestionIdx >= 0 && activeSuggestionIdx < suggestions.length) {
          handleProductSelected(suggestions[activeSuggestionIdx]);
        } else if (suggestions.length === 1) {
          handleProductSelected(suggestions[0]);
        } else {
          triggerSearchLookup();
        }
        return;
      }
    } else {
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerSearchLookup();
      }
    }
  };

  const triggerSearchLookup = async () => {
    // Read directly from DOM input value — barcode scanner types fast,
    // React state may not have updated yet when Enter fires
    const val = (searchRef.current?.value || search).trim();
    if (!val) return;
    // Sync state with actual input value
    setSearch(val);
    setSuggestions([]);
    setActiveSuggestionIdx(-1);
    try {
      const { data } = await api.get(`/products/barcode/${val}`);
      handleProductSelected(data);
    } catch {
      try {
        const { data } = await api.get(`/products/search?q=${encodeURIComponent(val)}`);
        if (Array.isArray(data) && data.length === 1) {
          handleProductSelected(data[0]);
        } else if (Array.isArray(data) && data.length > 1) {
          setSuggestions(data);
          setActiveSuggestionIdx(0);
        } else {
          toast.error('Product not found');
          setSearch('');
        }
      } catch {
        toast.error('Product not found');
        setSearch('');
      }
    }
  };

  const handleSearchChange = async e => {
    const val = e.target.value;
    setSearch(val);
    if (val.trim().length < 1) { 
      setSuggestions([]); 
      setActiveSuggestionIdx(-1);
      return; 
    }
    
    try {
      const { data } = await api.get(`/products/search?q=${encodeURIComponent(val.trim())}`);
      if (Array.isArray(data)) {
        // Sort/Filter results to match: first letter/prefix, barcode prefix, contains
        const query = val.toLowerCase().trim();
        const sorted = [...data].sort((a, b) => {
          const aName = a.name.toLowerCase();
          const bName = b.name.toLowerCase();
          const aBarcode = (a.barcode || '').toLowerCase();
          const bBarcode = (b.barcode || '').toLowerCase();

          // 1. Exact match on barcode
          if (aBarcode === query && bBarcode !== query) return -1;
          if (bBarcode === query && aBarcode !== query) return 1;

          // 2. Starts with name prefix
          const aStartsWith = aName.startsWith(query);
          const bStartsWith = bName.startsWith(query);
          if (aStartsWith && !bStartsWith) return -1;
          if (bStartsWith && !aStartsWith) return 1;

          // 3. Barcode starts with digits
          const aBarcodeStarts = aBarcode.startsWith(query);
          const bBarcodeStarts = bBarcode.startsWith(query);
          if (aBarcodeStarts && !bBarcodeStarts) return -1;
          if (bBarcodeStarts && !aBarcodeStarts) return 1;

          // Default name sorting
          return aName.localeCompare(bName);
        });

        setSuggestions(sorted.slice(0, 8));
        setActiveSuggestionIdx(0);
      } else {
        setSuggestions([]);
        setActiveSuggestionIdx(-1);
      }
    } catch { 
      setSuggestions([]); 
      setActiveSuggestionIdx(-1);
    }
  };

  // ── Stop Scanner ──
  const stopScanner = () => {
    try {
      if (controlsRef.current) {
        controlsRef.current.stop();
        controlsRef.current = null;
      }
    } catch {}
    // Force-stop all video tracks so camera light turns off
    try {
      if (videoRef.current && videoRef.current.srcObject) {
        videoRef.current.srcObject.getTracks().forEach(t => t.stop());
        videoRef.current.srcObject = null;
      }
    } catch {}
    setScanning(false);
    setShowScanner(false);
  };

  // ── Start Scanner ──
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
                toast.success(`Scanned: ${code}`);
                // Lookup product by barcode
                try {
                  const { data } = await api.get(`/products/barcode/${code}`);
                  handleProductSelected(data);
                } catch {
                  toast.error('Product not found in inventory');
                }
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

  // ── Void Camera Scanner ──
  const stopVoidScanner = () => {
    try {
      if (voidControlsRef.current) {
        voidControlsRef.current.stop();
        voidControlsRef.current = null;
      }
    } catch {}
    try {
      if (voidVideoRef.current && voidVideoRef.current.srcObject) {
        voidVideoRef.current.srcObject.getTracks().forEach(t => t.stop());
        voidVideoRef.current.srcObject = null;
      }
    } catch {}
    setShowVoidScanner(false);
    setTimeout(() => voidBarcodeRef.current?.focus(), 80);
  };

  const startVoidScanner = () => {
    setShowVoidScanner(true);
    // Scanner init is handled by useEffect after the video element mounts
  };

  // ── Init void scanner inline (video element is always in DOM, just hidden) ──
  useEffect(() => {
    if (!showVoidScanner) return;

    let cancelled = false;

    const initScanner = async () => {
      try {
        const devices = await BrowserMultiFormatReader.listVideoInputDevices();
        const cameraId = selectedCamera || devices[0]?.deviceId;
        if (!cameraId) { toast.error('No camera found'); setShowVoidScanner(false); return; }

        const reader = new BrowserMultiFormatReader();
        voidReaderRef.current = reader;

        const controls = await reader.decodeFromVideoDevice(
          cameraId,
          voidVideoRef.current,
          (result) => {
            if (result && !cancelled) {
              const code = result.getText();
              stopVoidScanner();
              setVoidBarcodeInput(code);
              setTimeout(() => voidReasonRef.current?.focus(), 100);
            }
          }
        );

        if (!cancelled) voidControlsRef.current = controls;
      } catch (err) {
        toast.error('Cannot access camera.');
        setShowVoidScanner(false);
      }
    };

    initScanner();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showVoidScanner]);

  // ── Void Manager Auth Modal State ──
  const [showVoidModal, setShowVoidModal]       = useState(false);
  const [voidBarcodeInput, setVoidBarcodeInput] = useState('');
  const [voidManagerPin, setVoidManagerPin]     = useState('');
  const [voidReason, setVoidReason]             = useState('');
  const [voidAuthError, setVoidAuthError]       = useState('');
  const [voidTarget, setVoidTarget]             = useState(null);
  const [voidMode, setVoidMode]                 = useState('sale');

  const voidBarcodeRef = useRef(null);
  const voidReasonRef  = useRef(null);

  // ── Credentials — update to match your DB values ──
  const MANAGER_BARCODE = 'MGS-VOID-9920';
  const MANAGER_PIN     = '1234';

  const openVoidSaleModal = () => {
    if (cart.length === 0) return;
    setVoidMode('sale');
    setVoidTarget(null);
    resetVoidModal();
    setShowVoidModal(true);
  };

  const openVoidItemModal = (itemId) => {
    setVoidMode('item');
    setVoidTarget(itemId);
    resetVoidModal();
    setShowVoidModal(true);
  };

  const resetVoidModal = () => {
    setVoidBarcodeInput('');
    setVoidManagerPin('');
    setVoidReason('');
    setVoidAuthError('');
    setTimeout(() => voidBarcodeRef.current?.focus(), 80);
  };

  // Called when user submits the void form — accepts barcode OR pin (either one is enough)
  const handleVoidSubmit = (e) => {
    if (e) e.preventDefault();

    const barcodeOk = voidBarcodeInput.trim() === MANAGER_BARCODE;
    const pinOk     = voidManagerPin === MANAGER_PIN;

    if (!barcodeOk && !pinOk) {
      if (!voidBarcodeInput && !voidManagerPin) {
        setVoidAuthError('Please scan the manager card or enter the PIN.');
      } else if (voidBarcodeInput && !barcodeOk) {
        setVoidAuthError('Invalid manager card. Please try again.');
      } else {
        setVoidAuthError('Incorrect PIN. Please try again.');
        setVoidManagerPin('');
      }
      return;
    }

    if (!voidReason.trim()) {
      setVoidAuthError('Please enter a reason for voiding.');
      voidReasonRef.current?.focus();
      return;
    }

    setVoidAuthError('');

    if (voidMode === 'sale') {
      setCart([]);
      setAmtPaid('');
      setDiscount(0);
      setSelectedCartIdx(-1);
      toast.error(`Sale VOIDED — ${voidReason.trim()}`);
    } else {
      const item = cart.find(i => i.id === voidTarget);
      removeItem(voidTarget);
      toast.error(`Voided: ${item?.name || 'Item'} — ${voidReason.trim()}`);
    }
    setShowVoidModal(false);
  };

  // ── Legacy alias (keyboard shortcut still works) ──
  const voidSale = () => openVoidSaleModal();

  // ── Park current transaction (F3) ──
  const parkTransaction = () => {
    if (cart.length === 0) { toast.error('Nothing to park — cart is empty'); return; }
    if (parkedTxns.length >= MAX_PARK_SLOTS) {
      toast.error(`Max ${MAX_PARK_SLOTS} parked transactions. Resume one first.`);
      return;
    }
    const slot = {
      id: Date.now(),
      cart: [...cart],
      discount,
      amountPaid,
      label: `Customer ${parkedTxns.length + 1} — ₱${(cart.reduce((s,i)=>s+i.price*i.qty,0) - parseFloat(discount||0)).toFixed(2)}`
    };
    setParkedTxns(prev => [...prev, slot]);
    setCart([]);
    setAmtPaid('');
    setDiscount(0);
    setSelectedCartIdx(-1);
    toast.success(`Transaction parked! Slot ${parkedTxns.length + 1} of ${MAX_PARK_SLOTS}`, {});
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  // ── Resume a parked transaction — auto-parks current cart if needed ──
  const resumeTransaction = (slotId = null) => {
    if (parkedTxns.length === 0) { toast.error('No parked transactions'); return; }
    const target = slotId
      ? parkedTxns.find(p => p.id === slotId)
      : parkedTxns[parkedTxns.length - 1];
    if (!target) return;

    // Auto-park current cart if there are items in it
    if (cart.length > 0) {
      if (parkedTxns.length >= MAX_PARK_SLOTS) {
        toast.error(`Max ${MAX_PARK_SLOTS} slots full. Complete or void a transaction first.`);
        return;
      }
      const autoSlot = {
        id: Date.now(),
        cart: [...cart],
        discount,
        amountPaid,
        label: `Customer — ₱${(cart.reduce((s,i)=>s+i.price*i.qty,0) - parseFloat(discount||0)).toFixed(2)}`
      };
      setParkedTxns(prev => [...prev.filter(p => p.id !== target.id), autoSlot]);
      toast('Current transaction parked automatically', { id: 'auto-park' });
    } else {
      setParkedTxns(prev => prev.filter(p => p.id !== target.id));
    }

    setCart(target.cart);
    setDiscount(target.discount);
    setAmtPaid(target.amountPaid);
    toast.success('Transaction resumed!', {});
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  // Keyboard Event Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      const isInput = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);

      // F1 or '/': Focus Search
      if (e.key === 'F1' || (e.key === '/' && !isInput)) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        toast('Search Focused', { id: 'focus-search' });
      }

      // F2: Toggle Camera Scanner
      if (e.key === 'F2') {
        e.preventDefault();
        if (showScanner) {
          stopScanner();
        } else {
          startScanner();
        }
      }

      // F3: Park current transaction
      if (e.key === 'F3') {
        e.preventDefault();
        parkTransaction();
      }

      // F4: Resume latest parked transaction
      if (e.key === 'F4') {
        e.preventDefault();
        resumeTransaction();
      }

      // F7 or Alt+V: Void entire sale
      if (e.key === 'F7' || (e.altKey && e.key.toLowerCase() === 'v')) {
        e.preventDefault();
        voidSale();
      }

      // F8: Focus Amount Paid input
      if (e.key === 'F8') {
        e.preventDefault();
        amountPaidRef.current?.focus();
        amountPaidRef.current?.select();
        toast('Enter Amount Paid', { id: 'focus-amount' });
      }

      // F9: Complete Sale
      if (e.key === 'F9' || (e.ctrlKey && e.key === 'Enter' && document.activeElement !== searchRef.current && !pendingProduct)) {
        e.preventDefault();
        processSale();
      }

      // Escape: clear suggestions, close modal or scanner, or close receipt
      if (e.key === 'Escape') {
        if (receipt) {
          e.preventDefault();
          setReceipt(null);
          return;
        }
        if (pendingProduct) {
          e.preventDefault();
          setPendingProduct(null);
          setTimeout(() => searchRef.current?.focus(), 50);
          return;
        }
        setSuggestions([]);
        setActiveSuggestionIdx(-1);
        stopScanner();
        if (isInput) {
          document.activeElement.blur();
        }
      }

      // P key: Print receipt (when receipt is shown)
      if (e.key.toLowerCase() === 'p' && receipt) {
        e.preventDefault();
        printReceipt();
      }

      // Exact Cash shortcut (Ctrl + E): Clears amount field and focuses it for manual entry
      if (e.ctrlKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (!cart.length) return;
        setAmtPaid('');
        toast('Enter amount paid manually', { id: 'tender-exact' });
        setTimeout(() => {
          if (amountPaidRef.current) {
            amountPaidRef.current.focus();
            amountPaidRef.current.select();
          }
        }, 50);
      }

      // Q Key: Focus the quantity box of the active cart item (when not typing in an input)
      if (e.key.toLowerCase() === 'q' && !isInput) {
        e.preventDefault();
        if (cart.length > 0 && selectedCartIdx >= 0) {
          const activeItem = cart[selectedCartIdx];
          const qtyInputEl = document.getElementById('cart-qty-' + activeItem.id);
          if (qtyInputEl) {
            qtyInputEl.focus();
            qtyInputEl.select();
            toast('Edit Qty directly', { id: 'focus-inline-qty' });
          }
        }
      }

      // Quick Cash Shortcuts (Ctrl + 1..6)
      if (e.ctrlKey && !e.shiftKey && !e.altKey) {
        const cashKeys = {
          '1': 20,
          '2': 50,
          '3': 100,
          '4': 200,
          '5': 500,
          '6': 1000
        };
        if (cashKeys[e.key]) {
          e.preventDefault();
          const amt = cashKeys[e.key];
          setAmtPaid(amt.toString());
          toast(`Tendered ₱${amt}`, { id: 'tender-fast' });
        }
      }

      // Cart Keyboard Adjustments (only when not focused in an input, OR with Alt key)
      if (cart.length > 0) {
        if (!isInput) {
          if (e.key === 'ArrowDown' || e.key === 'j') {
            e.preventDefault();
            setSelectedCartIdx(prev => (prev + 1) % cart.length);
          }
          if (e.key === 'ArrowUp' || e.key === 'k') {
            e.preventDefault();
            setSelectedCartIdx(prev => (prev - 1 + cart.length) % cart.length);
          }
          if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            updateQty(cart[selectedCartIdx].id, 1);
          }
          if (e.key === '-') {
            e.preventDefault();
            updateQty(cart[selectedCartIdx].id, -1);
          }
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            const item = cart[selectedCartIdx];
            if (item) openVoidItemModal(item.id);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, selectedCartIdx, finalAmt, showScanner, pendingProduct, showVoidModal, amountPaid, discount, parkedTxns]);

  // Cleanup on unmount
  useEffect(() => { return () => stopScanner(); }, []);

  // Auto-print receipt when receipt is available
  useEffect(() => {
    if (receipt) {
      // Wait a little for the receipt to render before printing
      setTimeout(() => {
        printReceipt();
      }, 300);
    }
  }, [receipt]);

  const updateQty = (id, delta) => setCart(prev =>
    prev.map(i => i.id === id ? { ...i, qty: Math.max(1, i.qty + delta) } : i).filter(i => i.qty > 0)
  );
  
  const removeItem = id => setCart(prev => prev.filter(i => i.id !== id));

  const processSale = async (amountPaidOverride = null) => {
    const paidVal = amountPaidOverride !== null ? amountPaidOverride : parseFloat(amountPaid);
    if (!cart.length)   return toast.error('Cart is empty');
    if (isNaN(paidVal) || paidVal <= 0) return toast.error('Enter amount paid');
    
    const currentFinalAmt = total - parseFloat(discount || 0);
    const currentChange = paidVal - currentFinalAmt;
    if (currentChange < 0)     return toast.error('Insufficient payment');
    
    setLoading(true);
    try {
      const { data } = await api.post('/sales', {
        customer_name: 'Walk-in',
        discount: parseFloat(discount || 0),
        amount_paid: paidVal,
        payment_method: 'cash',
        items: cart.map(i => ({ product_id: i.id, quantity: i.qty }))
      });
      const receiptData = {
        ...data,
        cart: [...cart],
        total: currentFinalAmt,
        discount: parseFloat(discount || 0),
        amount_paid: paidVal,
        change: currentChange,
        payment: 'cash',
        date: new Date()
      };
      setCart([]); setAmtPaid(''); setDiscount(0); setSelectedCartIdx(-1);
      setReceipt(receiptData);
      toast.success('Sale completed!');
    } catch (err) { 
      toast.error(err.response?.data?.message || 'Sale failed'); 
    } finally { 
      setLoading(false); 
    }
  };

  const printReceipt = () => {
    // Create receipt HTML string directly (safe for React)
    const receiptHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Receipt</title>
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          html, body {
            width: 72mm; /* Effective print width for 80mm paper */
            height: auto;
            background: white;
            color: black;
            font-family: Arial, sans-serif; /* Better for thermal printers */
            font-size: 11pt;
            line-height: 1.6;
          }
          @page {
            size: 80mm auto;
            margin: 0;
            padding: 0;
          }
          body {
            padding: 2mm 4mm; /* Adjusted padding */
          }
          .center { text-align: center; }
          .border-solid { border-top: 1px solid #000; margin: 6px 0 3px; }
          .border-dashed { border-top: 1px dashed #000; margin: 0 0 8px; }
          .row { 
            display: flex; 
            justify-content: space-between; 
            align-items: flex-start;
            margin-bottom: 2px;
          }
          .bold { font-weight: bold; }
          .item-row {
            margin-bottom: 4px;
          }
        </style>
      </head>
      <body>
        <div class="center">
          <div style="font-size: 18px; font-weight: bold; letter-spacing: 1px; margin-bottom: 2px;">MANINGDRUGSTORE</div>
          <div style="font-size: 10px;">Brgy. Odiong, Roxas, Oriental Mindoro</div>
        </div>
        <div class="border-solid"></div>
        <div class="border-dashed"></div>
        
        <div style="font-size: 10px;">
          <div style="margin-bottom: 2px;">Receipt# : ${receipt.receipt_no}</div>
          <div class="row">
            <span>Date: ${receipt.date.toLocaleDateString('en-PH', { month: '2-digit', day: '2-digit', year: 'numeric' })}</span>
            <span>Time: ${receipt.date.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <div class="row">
            <span>Terminal: POS-01</span>
            <span>Cashier: ${receipt.cashier_name || 'Cashier'}</span>
          </div>
        </div>
        <div class="border-solid"></div>
        <div class="border-dashed"></div>
        
        <div style="display: flex; font-size: 10px; font-weight: bold; margin-bottom: 4px;">
          <span style="width: 30px;">QTY</span>
          <span style="flex: 1;">ITEM</span>
          <span style="width: 50px; text-align: right;">PRICE</span>
          <span style="width: 55px; text-align: right;">AMT</span>
        </div>
        <div class="border-solid"></div>
        <div class="border-dashed"></div>
        
        ${receipt.cart.map(i => `
          <div class="item-row" style="font-size: 10px;">
            <div style="display: flex;">
              <span style="width: 30px;">${i.qty}</span>
              <span style="flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding-right: 4px;">${i.name}</span>
              <span style="width: 50px; text-align: right;">${Number(i.price).toFixed(2)}</span>
              <span style="width: 55px; text-align: right;">${(i.price * i.qty).toFixed(2)}</span>
            </div>
          </div>
        `).join('')}
        
        <div class="border-dashed" style="margin: 8px 0;"></div>
        
        <div class="row" style="font-size: 10px;">
          <span>Subtotal</span><span>${(receipt.total + receipt.discount).toFixed(2)}</span>
        </div>
        ${receipt.discount > 0 ? `
          <div class="row" style="font-size: 10px;">
            <span>Discount</span><span>-${receipt.discount.toFixed(2)}</span>
          </div>
        ` : ''}
        <div class="border-dashed" style="margin: 6px 0;"></div>
        <div class="row" style="font-weight: bold; font-size: 13px;">
          <span>TOTAL</span><span>P ${Number(receipt.total).toFixed(2)}</span>
        </div>
        <div class="border-solid"></div>
        <div class="border-dashed"></div>
        
        <div style="font-size: 10px;">
          <div class="row"><span>Payment:</span><span>CASH</span></div>
          <div class="row">
            <span>Tendered:</span>
            <span>P ${parseFloat(receipt.amount_paid || receipt.total).toFixed(2)}</span>
          </div>
          <div class="row" style="font-weight: bold;">
            <span>Change:</span>
            <span>P ${Number(Math.abs(receipt.change)).toFixed(2)}</span>
          </div>
        </div>
        
        <div class="border-solid"></div>
        <div class="border-dashed" style="margin: 0 0 10px;"></div>
        
        <div class="center" style="font-size: 10px;">
          <div style="font-weight: bold;">THANK YOU FOR SHOPPING!</div>
          <div>Please keep this receipt.</div>
        </div>
        
        <div class="center" style="margin-top: 12px;">
          <div style="display: inline-flex; gap: 1px; align-items: stretch; height: 40px;">
            ${[2,1,3,1,2,3,1,2,1,3,2,1,1,3,2,1,2,1,3,1,2,1,3,2,1,3,1,2,1,2,1,3,2,1,2,3,1,2,1,1,2,3].map(w => `<div style="width: ${w * 1.5}px; background: black; height: 100%;"></div>`).join('')}
          </div>
          <div style="font-size: 10px; letter-spacing: 2px; margin-top: 4px;">* ${receipt.receipt_no?.slice(-6) || '------'} *</div>
        </div>
      </body>
      </html>
    `;

    // Create a hidden iframe
    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.width = '0px';
    iframe.style.height = '0px';
    iframe.style.left = '-5000px';
    iframe.style.top = '-5000px';
    document.body.appendChild(iframe);

    // Write the receipt HTML to the iframe
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    iframeDoc.open();
    iframeDoc.write(receiptHTML);
    iframeDoc.close();

    // Wait for iframe to load then print
    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow?.print();
        // Remove the iframe after printing
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1000);
      }, 500);
    };
  };

  const inp = { width: '100%', padding: '10px 14px', border: '1.5px solid #e5e7eb', borderRadius: 9, fontSize: 14, boxSizing: 'border-box', outline: 'none', transition: 'border-color 0.2s', background: '#fff' };

  if (receipt) return (
    <div style={{ width: '100%', minHeight: '100vh', background: '#f8fafc', padding: '2rem', boxSizing: 'border-box' }}>
      <div style={{ maxWidth: 320, margin: '0 auto', animation: 'fadeIn 0.3s ease' }}>
        <style>{`
          @keyframes fadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to   { opacity: 1; transform: translateY(0); }
          }
        `}</style>

        <div id="receipt" style={{ background: '#fff', padding: '1rem 0.75rem', fontFamily: '"Courier New", Courier, monospace', fontSize: 12, color: '#000', lineHeight: 1.5, border: '1px solid #e5e7eb', borderRadius: 12, boxShadow: '0 10px 25px rgba(0,0,0,0.05)', width: '100%', boxSizing: 'border-box' }}>

          {/* Header */}
          <div style={{ textAlign: 'center', marginBottom: '0.3rem' }}>
            <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: 1 }}>MANINGDRUGSTORE</div>
            <div style={{ fontSize: 10 }}>Brgy. Odiong, Roxas, Oriental Mindoro</div>
          </div>
          <div style={{ borderTop: '1px solid #000', margin: '0.3rem 0 0.1rem' }} />
          <div style={{ borderTop: '1px dashed #000', margin: '0 0 0.4rem' }} />

          {/* Transaction Info */}
          <div style={{ fontSize: 10 }}>
            <div>Receipt# : {receipt.receipt_no}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Date: {receipt.date.toLocaleDateString('en-PH', { month: '2-digit', day: '2-digit', year: 'numeric' })}</span>
              <span>Time: {receipt.date.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Terminal: POS-01</span>
              <span>Cashier: {receipt.cashier_name || 'Cashier'}</span>
            </div>
          </div>
          <div style={{ borderTop: '1px solid #000', margin: '0.4rem 0 0.1rem' }} />
          <div style={{ borderTop: '1px dashed #000', margin: '0 0 0.4rem' }} />

          {/* Column Headers */}
          <div style={{ display: 'flex', fontSize: 10, fontWeight: 700 }}>
            <span style={{ width: 24 }}>QTY</span>
            <span style={{ flex: 1 }}>ITEM</span>
            <span style={{ width: 46, textAlign: 'right' }}>PRICE</span>
            <span style={{ width: 46, textAlign: 'right' }}>AMT</span>
          </div>
          <div style={{ borderTop: '1px solid #000', margin: '0.3rem 0 0.1rem' }} />
          <div style={{ borderTop: '1px dashed #000', margin: '0 0 0.4rem' }} />

          {/* Items */}
          {receipt.cart.map(i => (
            <div key={i.id} style={{ fontSize: 10, marginBottom: 2 }}>
              <div style={{ display: 'flex' }}>
                <span style={{ width: 24 }}>{i.qty}</span>
                <span style={{ flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', maxWidth: 120 }}>{i.name}</span>
                <span style={{ width: 46, textAlign: 'right' }}>{Number(i.price).toFixed(2)}</span>
                <span style={{ width: 46, textAlign: 'right' }}>{(i.price * i.qty).toFixed(2)}</span>
              </div>
            </div>
          ))}

          <div style={{ borderTop: '1px dashed #000', margin: '0.4rem 0' }} />

          {/* Totals */}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
            <span>Subtotal</span><span>{(receipt.total + receipt.discount).toFixed(2)}</span>
          </div>
          {receipt.discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
              <span>Discount</span><span>-{receipt.discount.toFixed(2)}</span>
            </div>
          )}
          <div style={{ borderTop: '1px dashed #000', margin: '0.3rem 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 12 }}>
            <span>TOTAL</span><span>P {Number(receipt.total).toFixed(2)}</span>
          </div>
          <div style={{ borderTop: '1px solid #000', margin: '0.4rem 0 0.1rem' }} />
          <div style={{ borderTop: '1px dashed #000', margin: '0 0 0.4rem' }} />

          {/* Payment */}
          <div style={{ fontSize: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Payment:</span><span>CASH</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Tendered:</span>
              <span>P {parseFloat(receipt.amount_paid || receipt.total).toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>Change:</span>
              <span>P {Number(Math.abs(receipt.change)).toFixed(2)}</span>
            </div>
          </div>

          <div style={{ borderTop: '1px solid #000', margin: '0.4rem 0 0.1rem' }} />
          <div style={{ borderTop: '1px dashed #000', margin: '0 0 0.6rem' }} />

          {/* Footer */}
          <div style={{ textAlign: 'center', fontSize: 10 }}>
            <div style={{ fontWeight: 700 }}>THANK YOU FOR SHOPPING!</div>
            <div>Please keep this receipt.</div>
          </div>

          {/* Barcode */}
          <div style={{ textAlign: 'center', marginTop: '0.6rem' }}>
            <div style={{ display: 'inline-flex', gap: 1, alignItems: 'stretch', height: 40 }}>
              {[2,1,3,1,2,3,1,2,1,3,2,1,1,3,2,1,2,1,3,1,2,1,3,2,1,3,1,2,1,2,1,3,2,1,2,3,1,2,1,1,2,3].map((w, i) => (
                <div key={i} style={{ width: w * 1.5, background: '#000', height: '100%' }} />
              ))}
            </div>
            <div style={{ fontSize: 10, letterSpacing: 2, marginTop: 3 }}>* {receipt.receipt_no?.slice(-6) || '------'} *</div>
          </div>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 10, marginTop: '1.25rem' }}>
          <button id="btn_print_receipt" onClick={printReceipt} style={{ flex: 1, padding: '12px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: 'pointer', transition: 'background 0.2s', boxShadow: '0 4px 12px rgba(6,95,70,0.2)' }} onMouseEnter={e => e.currentTarget.style.background = '#044e39'} onMouseLeave={e => e.currentTarget.style.background = '#065f46'}>
            Print Receipt [P]
          </button>
          <button id="btn_new_sale" onClick={() => setReceipt(null)} style={{ flex: 1, padding: '12px', background: '#fff', border: '1.5px solid #d1d5db', borderRadius: 9, fontSize: 14, fontWeight: 500, cursor: 'pointer', transition: 'background 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'} onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
            New Sale [Esc]
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <Layout>
      {/* Fixed-height container wrapper to prevent page-level scrolling */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: '1fr 320px', 
        gap: 16, 
        height: 'calc(100vh - 88px)', 
        maxHeight: 'calc(100vh - 88px)', 
        overflow: 'hidden', 
        boxSizing: 'border-box',
        paddingBottom: 0,
        minWidth: 0
      }}>
        
        {/* Left Column — Search + Cart */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
          
          {/* Header Row */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexShrink: 0 }}>
            <h1 style={{ fontSize: 20, fontWeight: 800, color: '#111827', margin: 0, letterSpacing: '-0.5px' }}>Transaction Desk</h1>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {/* Parked slot badges — clickable anytime, auto-parks current cart if needed */}
              {parkedTxns.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => resumeTransaction(p.id)}
                  title={`Resume: ${p.label}`}
                  style={{
                    padding: '5px 10px',
                    background: '#fefce8',
                    color: '#854d0e',
                    border: '1.5px solid #fde68a',
                    borderRadius: 7,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 4,
                    maxWidth: 130, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = '#fef08a'; e.currentTarget.style.borderColor = '#facc15'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = '#fefce8'; e.currentTarget.style.borderColor = '#fde68a'; }}
                >
                  Slot {i + 1}
                </button>
              ))}
              <button
                onClick={parkTransaction}
                disabled={cart.length === 0 || parkedTxns.length >= MAX_PARK_SLOTS}
                title="Park transaction [F3]"
                style={{
                  padding: '6px 12px',
                  background: (cart.length === 0 || parkedTxns.length >= MAX_PARK_SLOTS) ? '#f3f4f6' : '#fffbeb',
                  color: (cart.length === 0 || parkedTxns.length >= MAX_PARK_SLOTS) ? '#9ca3af' : '#92400e',
                  border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600,
                  cursor: (cart.length === 0 || parkedTxns.length >= MAX_PARK_SLOTS) ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6, transition: 'all 0.2s'
                }}
              >
                Hold [F3]
              </button>
            </div>
          </div>

          {/* Search + Camera Button Bar */}
          <div style={{ 
            background: 'linear-gradient(135deg, #065f46 0%, #044e39 100%)', 
            borderRadius: 12, 
            padding: '0.75rem 1rem', 
            marginBottom: '0.75rem', 
            boxShadow: '0 4px 15px rgba(6,95,70,0.1)', 
            display: 'flex', 
            gap: 10, 
            alignItems: 'center', 
            position: 'relative',
            flexShrink: 0 
          }}>
            <div style={{ flex: 1, position: 'relative', display: 'flex', gap: 8 }}>
              <div style={{ flex: 1, position: 'relative' }}>
                <input
                  id="search_product"
                  ref={searchRef}
                  value={search}
                  onChange={handleSearchChange}
                  onKeyDown={handleKeyDown}
                  placeholder="Type product name, first letter, or scan barcode..."
                  autoFocus
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: 'none', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                />
                {search && (
                  <button onClick={() => { setSearch(''); setSuggestions([]); searchRef.current?.focus(); }} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', fontSize: 13, color: '#9ca3af', cursor: 'pointer' }} title="Clear [Esc]">✕</button>
                )}

                {/* Suggestions dropdown */}
                {suggestions.length > 0 && (
                  <div style={{ position: 'absolute', top: '110%', left: 0, right: 0, background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', zIndex: 100, boxShadow: '0 10px 30px rgba(0,0,0,0.18)', overflow: 'hidden' }}>
                    {suggestions.map((p, idx) => {
                      // Highlight matching characters in product name
                      const query = search.trim().toLowerCase();
                      const name = p.name;
                      const lowerName = name.toLowerCase();
                      const matchIdx = lowerName.indexOf(query);
                      const highlighted = matchIdx >= 0
                        ? <span>{name.slice(0, matchIdx)}<strong style={{ color: '#065f46', background: '#dcfce7', borderRadius: 2, padding: '0 1px' }}>{name.slice(matchIdx, matchIdx + query.length)}</strong>{name.slice(matchIdx + query.length)}</span>
                        : <span>{name}</span>;

                      return (
                        <div key={p.id}
                          onClick={() => handleProductSelected(p)}
                          style={{
                            padding: '9px 14px',
                            cursor: 'pointer',
                            borderBottom: '1px solid #f3f4f6',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: 12,
                            background: activeSuggestionIdx === idx ? '#f0fdf4' : '#fff',
                            borderLeft: activeSuggestionIdx === idx ? '4px solid #065f46' : '4px solid transparent',
                            transition: 'background 0.1s'
                          }}
                          onMouseEnter={() => setActiveSuggestionIdx(idx)}>
                          <div>
                            <div style={{ fontWeight: 600, color: '#111827' }}>{highlighted}</div>
                            <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>BC: {p.barcode || 'N/A'} • Stock: {p.stock_quantity}</div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 12 }}>
                            <div style={{ fontWeight: 700, color: '#065f46', fontSize: 13 }}>₱{Number(p.price).toFixed(2)}</div>
                          </div>
                        </div>
                      );
                    })}
                    <div style={{ padding: '6px 14px', background: '#f9fafb', fontSize: 10, color: '#9ca3af', display: 'flex', gap: 10 }}>
                      <span>↑↓ navigate</span><span>Enter select</span><span>Esc close</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Cart Table Container with internal scroll only */}
          <div 
            ref={cartContainerRef}
            tabIndex={0}
            style={{ 
              background: '#fff', 
              borderRadius: 12, 
              border: '1px solid #e5e7eb', 
              flex: 1, 
              minHeight: 0, 
              overflowY: 'auto', 
              boxShadow: '0 4px 6px rgba(0,0,0,0.01)', 
              outline: 'none' 
            }}
          >
            {cart.length === 0 ? (
              <div style={{ padding: '4rem 2rem', textAlign: 'center', color: '#9ca3af' }}>
                <div style={{ fontSize: 36, marginBottom: 8 }}></div>
                <h3 style={{ fontSize: 14, color: '#4b5563', margin: '0 0 4px 0', fontWeight: 600 }}>No items in cart</h3>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: 0 }}>Press <kbd style={{ padding: '1px 5px', background: '#f3f4f6', borderRadius: 4, border: '1px solid #d1d5db', fontSize: 10 }}>F1</kbd> to search or scan products.</p>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb', position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr>
                    {['Product','Price','Qty','Subtotal','Actions'].map((h, i) => (
                      <th key={h} style={{ textAlign: i === 4 ? 'center' : 'left', padding: '10px 14px', color: '#4b5563', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item, idx) => (
                    <tr 
                      key={item.id} 
                      onClick={() => setSelectedCartIdx(idx)}
                      style={{ 
                        borderBottom: '1px solid #f3f4f6', 
                        cursor: 'pointer',
                        background: selectedCartIdx === idx ? '#f0fdf4' : 'transparent',
                        transition: 'background 0.2s',
                        borderLeft: selectedCartIdx === idx ? '4px solid #065f46' : '4px solid transparent'
                      }}
                    >
                      <td style={{ padding: '10px 14px' }}>
                        <div style={{ fontWeight: 600, color: '#111827' }}>{item.name}</div>
                        <div style={{ fontSize: 10, color: '#6b7280', marginTop: 1 }}>BC: {item.barcode}</div>
                      </td>
                      <td style={{ padding: '10px 14px', color: '#374151' }}>₱{Number(item.price).toFixed(2)}</td>
                      <td style={{ padding: '10px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            id={`cart-qty-${item.id}`}
                            type="number"
                            min="1"
                            max={item.stock_quantity}
                            value={item.qty}
                            onKeyDown={(e) => {
                              preventMinus(e);
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                e.target.blur();
                                searchRef.current?.focus();
                              }
                            }}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              if (!isNaN(val) && val > 0) {
                                setCart(prev => prev.map(i => i.id === item.id ? { ...i, qty: Math.min(item.stock_quantity, val) } : i));
                              } else if (e.target.value === '') {
                                setCart(prev => prev.map(i => i.id === item.id ? { ...i, qty: '' } : i));
                              }
                            }}
                            onBlur={() => {
                              if (item.qty === '') {
                                setCart(prev => prev.map(i => i.id === item.id ? { ...i, qty: 1 } : i));
                              }
                            }}
                            style={{ 
                              width: 55, 
                              height: 28, 
                              textAlign: 'center', 
                              fontWeight: 700, 
                              color: '#111827', 
                              border: '1.5px solid #065f46', 
                              borderRadius: 5,
                              outline: 'none',
                              background: '#fff',
                              fontSize: 13
                            }}
                          />
                        </div>
                      </td>
                      <td style={{ padding: '10px 14px', fontWeight: 700, color: '#111827' }}>₱{(item.price * item.qty).toFixed(2)}</td>
                      <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                        <button 
                          onClick={(e) => { e.stopPropagation(); openVoidItemModal(item.id); }} 
                          style={{ background: '#fef2f2', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '4px 8px', borderRadius: 5, fontSize: 11, fontWeight: 600 }}
                        >
                          Void
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Column — Payment & Checkout Panel (Internal scroll if small screens) */}
        <div style={{ 
          background: '#fff', 
          borderRadius: 12, 
          border: '1px solid #e5e7eb', 
          padding: '1rem', 
          height: '100%', 
          display: 'flex', 
          flexDirection: 'column', 
          boxSizing: 'border-box',
          overflow: 'hidden',
          boxShadow: '0 4px 15px rgba(0,0,0,0.03)' 
        }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: '0.75rem', color: '#111827', letterSpacing: '-0.3px', display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
             Checkout Desk
          </h2>

          <div style={{ background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)', borderRadius: 10, padding: '10px 14px', marginBottom: '0.5rem', border: '1px solid #86efac', flexShrink: 0 }}>
            <div style={{ fontSize: 10, color: '#16a34a', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 2 }}>Total Amount Due</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: '#065f46', letterSpacing: '-1px' }}>₱{finalAmt.toFixed(2)}</div>
          </div>

          {/* Discount Field */}
          <div style={{ marginBottom: '0.5rem', flexShrink: 0 }}>
            <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#4b5563', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Discount (₱)</label>
            <input 
              type="number" 
              min="0" 
              onKeyDown={preventMinus}
              value={discount} 
              onChange={e => setDiscount(e.target.value)} 
              style={{ ...inp, padding: '8px 12px' }} 
              placeholder="0.00" 
            />
          </div>

          <div style={{ background: '#f9fafb', borderRadius: 10, padding: '10px 14px', marginBottom: '0.75rem', fontSize: 12, border: '1px solid #f3f4f6', flexShrink: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#4b5563' }}>
              <span>Subtotal</span><span>₱{total.toFixed(2)}</span>
            </div>
            {discount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#dc2626', fontWeight: 600 }}>
              <span>Discount</span><span>-₱{parseFloat(discount).toFixed(2)}</span>
            </div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 13, borderTop: '1px solid #e5e7eb', paddingTop: 6, marginTop: 4, color: '#111827' }}>
              <span>Total</span><span>₱{finalAmt.toFixed(2)}</span>
            </div>
          </div>

          {/* Amount Paid Section */}
          <div style={{ marginBottom: '0.5rem', flexShrink: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: '#4b5563', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Amount Paid (₱) [F8]</label>
              <button 
                onClick={() => {
                  setAmtPaid('');
                  toast('Enter amount paid manually', { id: 'tender-exact' });
                  setTimeout(() => { amountPaidRef.current?.focus(); amountPaidRef.current?.select(); }, 50);
                }}
                style={{ fontSize: 10, background: '#f0fdf4', color: '#065f46', border: '1px solid #bbf7d0', borderRadius: 4, padding: '1px 5px', fontWeight: 600, cursor: 'pointer' }}
              >
                Exact [Ctrl+E]
              </button>
            </div>
            <input 
              id="amount_paid"
              ref={amountPaidRef}
              type="number" 
              min="0"
              onKeyDown={e => {
                preventMinus(e);
                // Clear the 0 on first real keypress so user doesn't have to delete it
                if (amountPaid === '' && /^[0-9]$/.test(e.key)) {
                  // allow natural input — value will replace
                }
              }}
              value={amountPaid === '' ? '0' : amountPaid}
              onFocus={e => { e.target.select(); }}
              onChange={e => {
                let v = e.target.value;
                // Strip leading zeros (e.g. "020" → "20")
                v = v.replace(/^0+(\d)/, '$1');
                if (v === '' || v === '0') { setAmtPaid(''); }
                else { setAmtPaid(v); }
              }}
              style={{ ...inp, padding: '10px 12px', fontSize: 16, fontWeight: 800, textAlign: 'right', color: '#111827', border: '2px solid #065f46' }} 
            />
          </div>

          {/* Change Due — always visible */}
          {(
            <div style={{ 
              background: change >= 0 ? 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)' : 'linear-gradient(135deg, #fff5f5 0%, #fee2e2 100%)', 
              borderRadius: 10, 
              padding: '10px 14px', 
              marginBottom: '0.5rem',
              border: change >= 0 ? '1px solid #86efac' : '1px solid #fca5a5',
              flexShrink: 0
            }}>
              <div style={{ fontSize: 10, color: change >= 0 ? '#16a34a' : '#dc2626', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 2 }}>
                {change >= 0 ? 'Change Due' : 'Shortage/Balance'}
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: change >= 0 ? '#065f46' : '#b91c1c', letterSpacing: '-1px' }}>
                ₱{Math.abs(change).toFixed(2)}
              </div>
            </div>
          )}

          {/* Process Sale Button */}
          <button 
            id="btn_complete_sale"
            onClick={() => processSale()} 
            disabled={loading || !cart.length || (amountPaid !== '' && change < 0)}
            style={{ 
              width: '100%', 
              padding: '20px', 
              background: (!cart.length || loading || (amountPaid !== '' && change < 0)) ? '#9ca3af' : '#065f46', 
              color: '#fff', 
              border: 'none', 
              borderRadius: 10, 
              fontSize: 15, 
              fontWeight: 700, 
              cursor: (!cart.length || loading || (amountPaid !== '' && change < 0)) ? 'not-allowed' : 'pointer',
              boxShadow: (!cart.length || loading) ? 'none' : '0 4px 12px rgba(6,95,70,0.2)',
              marginTop: '0.5rem',
              flexShrink: 0
            }}
            onMouseEnter={e => { if (cart.length && !loading && change >= 0) e.currentTarget.style.background = '#044e39'; }}
            onMouseLeave={e => { if (cart.length && !loading && change >= 0) e.currentTarget.style.background = '#065f46'; }}
          >
            {loading ? 'Processing...' : '✓ Complete Sale [F9]'}
          </button>
        </div>
      </div>

      {/* ── SHORTCUTS FOOTER legend DOCK ── */}
      <div className="no-print" style={{ position: 'fixed', bottom: 0, left: 220, right: 0, background: '#1e293b', borderTop: '1px solid #334155', padding: '6px 20px', display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', zIndex: 999 }}>
        {[
          { key: 'F1', desc: 'Search' },
          { key: 'F2', desc: 'Camera Scan' },
          { key: 'F3', desc: 'Hold/Park' },
          { key: 'F4', desc: 'Resume' },
          { key: 'F7', desc: 'Void Sale' },
          { key: 'F8', desc: 'Pay Field' },
          { key: 'F9 / Ctrl+Enter', desc: 'Complete' },
          { key: 'Esc', desc: 'Clear / Exit' },
          { key: 'Ctrl+E', desc: 'Exact Amount' },
          { key: 'Ctrl+1..6', desc: 'Bills' },
          { key: '↑/↓', desc: 'Select Row' },
          { key: 'Q', desc: 'Edit Selected Qty' },
          { key: '+/-', desc: 'Qty' },
          { key: 'Del/BS', desc: 'Void Item' }
        ].map(sc => (
          <div key={sc.key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: '#cbd5e1' }}>
            <span style={{ background: '#475569', color: '#fff', padding: '1px 5px', borderRadius: 4, fontWeight: 700, border: '1px solid #64748b' }}>{sc.key}</span>
            <span>{sc.desc}</span>
          </div>
        ))}
      </div>

      {/* ── QUANTITY POPUP MODAL ── */}
      {pendingProduct && (
        <div style={{ 
          position: 'fixed', 
          inset: 0, 
          background: 'rgba(15,23,42,0.7)', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          zIndex: 1100, 
          backdropFilter: 'blur(3px)',
          animation: 'fadeIn 0.15s ease-out'
        }}>
          <form 
            onSubmit={confirmAddProduct}
            style={{ 
              background: '#fff', 
              borderRadius: 16, 
              width: '100%', 
              maxWidth: 380, 
              overflow: 'hidden', 
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)', 
              border: '1px solid #e5e7eb',
              animation: 'slideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1)' 
            }}
          >
            {/* Modal Header */}
            <div style={{ background: '#065f46', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ color: '#fff', fontSize: 14, fontWeight: 700, margin: 0 }}>Enter Quantity</h3>
              <button 
                type="button" 
                onClick={() => { setPendingProduct(null); setTimeout(() => searchRef.current?.focus(), 50); }}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%', width: 24, height: 24, color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div style={{ padding: '16px' }}>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>{pendingProduct.name}</div>
                <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
                  Price: <span style={{ fontWeight: 600, color: '#065f46' }}>₱{Number(pendingProduct.price).toFixed(2)}</span> • Stock Available: <span style={{ fontWeight: 600 }}>{pendingProduct.stock_quantity}</span>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#4b5563', marginBottom: 6, textTransform: 'uppercase' }}>Quantity</label>
                <input 
                  ref={qtyInputRef}
                  type="number"
                  min="1"
                  max={pendingProduct.stock_quantity}
                  onKeyDown={preventMinus}
                  value={qtyInput}
                  onChange={e => setQtyInput(e.target.value)}
                  style={{ 
                    width: '100%', 
                    padding: '12px 14px', 
                    border: '2px solid #065f46', 
                    borderRadius: 8, 
                    fontSize: 20, 
                    fontWeight: 700, 
                    textAlign: 'center', 
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button 
                  type="button" 
                  onClick={() => { setPendingProduct(null); setTimeout(() => searchRef.current?.focus(), 50); }}
                  style={{ flex: 1, padding: '10px', border: '1.5px solid #d1d5db', borderRadius: 8, fontSize: 13, fontWeight: 600, background: '#fff', color: '#4b5563', cursor: 'pointer' }}
                >
                  Cancel [Esc]
                </button>
                <button 
                  type="submit"
                  style={{ flex: 1, padding: '10px', background: '#065f46', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                >
                  Add to Cart [Enter]
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Camera scanner modal */}
      {showScanner && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(3px)' }}>
          <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 440, overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.3)' }}>
            {/* Header */}
            <div style={{ background: '#065f46', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ color: '#fff', fontSize: 14, fontWeight: 700, margin: 0 }}>📷 Scan Product Barcode</h2>
              <button onClick={stopScanner}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%', width: 24, height: 24, color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
            </div>

            {/* Video feed */}
            <div style={{ position: 'relative', background: '#0f172a' }}>
              <video ref={videoRef} style={{ width: '100%', height: 280, objectFit: 'cover', display: 'block' }} />

              {/* Scan overlay */}
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <div style={{ width: 220, height: 110, border: '3px solid #10b981', borderRadius: 10, boxShadow: '0 0 0 9999px rgba(15,23,42,0.55)', position: 'relative' }}>
                  {[{top:0,left:0},{top:0,right:0},{bottom:0,left:0},{bottom:0,right:0}].map((pos, i) => (
                    <div key={i} style={{ position: 'absolute', width: 14, height: 14, borderColor: '#10b981', borderStyle: 'solid',
                      borderTopWidth: i < 2 ? 3 : 0, borderBottomWidth: i >= 2 ? 3 : 0,
                      borderLeftWidth: i % 2 === 0 ? 3 : 0, borderRightWidth: i % 2 !== 0 ? 3 : 0, ...pos }} />
                  ))}
                  <div style={{ position: 'absolute', left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, #10b981, transparent)', animation: 'scanline 1.5s linear infinite', top: '50%' }} />
                </div>
              </div>
            </div>

            <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'center' }}>
              <button onClick={stopScanner} style={{ padding: '8px 24px', border: '1.5px solid #d1d5db', borderRadius: 8, fontSize: 12, cursor: 'pointer', background: '#fff', color: '#374151', fontWeight: 600 }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MANAGER VOID AUTHORIZATION MODAL ── */}
      {showVoidModal && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, backdropFilter: 'blur(4px)', animation: 'fadeIn 0.15s ease-out' }}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.stopPropagation(); setShowVoidModal(false); return; }
            // Number keys 0-9 → PIN input (only when not typing in reason textarea)
            if (document.activeElement !== voidReasonRef.current) {
              if (/^[0-9]$/.test(e.key)) {
                e.preventDefault();
                setVoidManagerPin(prev => prev.length < 4 ? prev + e.key : prev);
                setVoidAuthError('');
                return;
              }
              if (e.key === 'Backspace') {
                e.preventDefault();
                setVoidManagerPin(prev => prev.slice(0, -1));
                setVoidAuthError('');
                return;
              }
              if (e.key === 'Delete') {
                e.preventDefault();
                setVoidManagerPin('');
                setVoidAuthError('');
                return;
              }
            }
            if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); handleVoidSubmit(); }
          }}
        >
          <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 620, overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.35)', border: '1px solid #e5e7eb', animation: 'slideUp 0.2s cubic-bezier(0.16,1,0.3,1)' }}>

            {/* Header */}
            <div style={{ background: '#991b1b', padding: '13px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>🔐</div>
                <div>
                  <div style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>Manager Authorization Required</div>
                  <div style={{ color: '#fca5a5', fontSize: 10, marginTop: 1 }}>
                    {voidMode === 'sale' ? '🗑️ Void Entire Sale' : `🗑️ Void Item: ${cart.find(i => i.id === voidTarget)?.name || ''}`}
                  </div>
                </div>
              </div>
              <button onClick={() => setShowVoidModal(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: '50%', width: 28, height: 28, color: '#fff', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title="Close [Esc]"
              >✕</button>
            </div>

            {/* Two-column body */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0 }}>

              {/* ── LEFT: Card / Barcode Scan + Reason ── */}
              <div style={{ padding: '18px 16px 18px 18px', borderRight: '1px solid #f3f4f6' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#4b5563', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>
                   Scan Manager Card
                </div>

                {/* Inline scan area — shows camera feed OR status */}
                <div style={{ border: voidBarcodeInput ? '2px solid #16a34a' : showVoidScanner ? '2px solid #991b1b' : '2px dashed #d1d5db', borderRadius: 10, overflow: 'hidden', marginBottom: 10, transition: 'border-color 0.2s', background: '#000', position: 'relative' }}>
                  {/* Camera video — always rendered so ref is always attached */}
                  <video
                    ref={voidVideoRef}
                    style={{ width: '100%', height: 140, objectFit: 'cover', display: showVoidScanner && !voidBarcodeInput ? 'block' : 'none' }}
                  />

                  {/* Scan line overlay on top of video */}
                  {showVoidScanner && !voidBarcodeInput && (
                    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <div style={{ width: '80%', height: '60%', border: '2px solid #f87171', borderRadius: 6, position: 'relative' }}>
                        <div style={{ position: 'absolute', left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, #f87171, transparent)', animation: 'scanline 1.5s linear infinite', top: '50%' }} />
                      </div>
                    </div>
                  )}

                  {/* Success state */}
                  {voidBarcodeInput && (
                    <div style={{ padding: '18px 14px', textAlign: 'center', background: '#f0fdf4' }}>
                      <div style={{ fontSize: 26, marginBottom: 5 }}>✅</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#15803d' }}>Card Verified</div>
                      <div style={{ fontSize: 10, color: '#16a34a', marginTop: 3, letterSpacing: 1 }}>{voidBarcodeInput}</div>
                    </div>
                  )}

                  {/* Idle state (no camera, no result) */}
                  {!showVoidScanner && !voidBarcodeInput && (
                    <div style={{ padding: '18px 14px', textAlign: 'center', background: '#fafafa' }}>
                      <div style={{ fontSize: 26, marginBottom: 5 }}>📡</div>
                      <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 3 }}>Tap card on scanner</div>
                      <div style={{ fontSize: 10, color: '#9ca3af' }}>or type barcode below</div>
                    </div>
                  )}
                </div>

                {/* Barcode text input — auto-captures USB scanner */}
                <input
                  ref={voidBarcodeRef}
                  type="text"
                  autoComplete="off"
                  value={voidBarcodeInput}
                  onChange={e => { setVoidBarcodeInput(e.target.value); setVoidAuthError(''); }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); voidReasonRef.current?.focus(); } }}
                  placeholder="Scan or type barcode..."
                  style={{ width: '100%', padding: '9px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 12, outline: 'none', boxSizing: 'border-box', background: '#fff', color: '#111827' }}
                  onFocus={e => e.target.style.borderColor = '#991b1b'}
                  onBlur={e => e.target.style.borderColor = '#e5e7eb'}
                />

                {/* Toggle camera button */}
                {!voidBarcodeInput && (
                  <button type="button" onClick={showVoidScanner ? stopVoidScanner : startVoidScanner}
                    style={{ width: '100%', marginTop: 8, padding: '8px', fontSize: 11, fontWeight: 700, color: showVoidScanner ? '#374151' : '#991b1b', background: showVoidScanner ? '#f3f4f6' : '#fef2f2', border: showVoidScanner ? '1px solid #d1d5db' : '1px solid #fecaca', borderRadius: 7, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                  >
                    {showVoidScanner ? '⏹ Stop Camera' : '📷 Open Camera Scanner'}
                  </button>
                )}

                {/* Reason field */}
                <div style={{ marginTop: 14 }}>
                  <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#4b5563', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                     Void Reason <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <textarea
                    ref={voidReasonRef}
                    rows={2}
                    value={voidReason}
                    onChange={e => { setVoidReason(e.target.value); setVoidAuthError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); handleVoidSubmit(); } }}
                    placeholder="e.g. Wrong item scanned, customer changed mind..."
                    style={{ width: '100%', padding: '9px 11px', border: '1.5px solid #d1d5db', borderRadius: 8, fontSize: 12, outline: 'none', resize: 'vertical', boxSizing: 'border-box', minHeight: 58, lineHeight: 1.5, background: '#fafafa', transition: 'border-color 0.2s' }}
                    onFocus={e => e.target.style.borderColor = '#991b1b'}
                    onBlur={e => e.target.style.borderColor = '#d1d5db'}
                  />
                  <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 3 }}>
                    <kbd style={{ background: '#f1f5f9', border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px', fontSize: 9 }}>Ctrl+Enter</kbd> to confirm
                  </div>
                </div>
              </div>

              {/* ── RIGHT: PIN Pad ── */}
              <div style={{ padding: '18px 18px 18px 16px', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#4b5563', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Enter PIN</div>
                  <span style={{ fontSize: 9, background: '#f1f5f9', color: '#64748b', padding: '2px 6px', borderRadius: 4, border: '1px solid #e2e8f0', fontWeight: 600 }}>keyboard: 0–9</span>
                </div>

                {/* PIN dots */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14 }}>
                  {[0,1,2,3].map(i => (
                    <div key={i} style={{ width: 14, height: 14, borderRadius: '50%', background: i < voidManagerPin.length ? '#991b1b' : '#f3f4f6', border: i < voidManagerPin.length ? '1.5px solid #991b1b' : '1.5px solid #d1d5db', transition: 'all 0.15s' }} />
                  ))}
                </div>

                {/* Numpad */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7, flex: 1 }}>
                  {['1','2','3','4','5','6','7','8','9'].map(n => (
                    <button key={n} type="button"
                      onClick={() => { if (voidManagerPin.length < 4) { setVoidManagerPin(p => p + n); setVoidAuthError(''); } }}
                      style={{ padding: '13px 0', fontSize: 18, fontWeight: 600, background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, cursor: 'pointer', color: '#111827', transition: 'background 0.1s' }}
                      onMouseEnter={e => e.currentTarget.style.background = '#f3f4f6'}
                      onMouseLeave={e => e.currentTarget.style.background = '#f9fafb'}
                      onMouseDown={e => e.currentTarget.style.transform = 'scale(0.94)'}
                      onMouseUp={e => e.currentTarget.style.transform = 'scale(1)'}
                    >{n}</button>
                  ))}
                  <button type="button" onClick={() => { setVoidManagerPin(''); setVoidAuthError(''); }}
                    style={{ padding: '13px 0', fontSize: 11, fontWeight: 700, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, cursor: 'pointer', color: '#b91c1c' }}
                  >Clear</button>
                  <button type="button"
                    onClick={() => { if (voidManagerPin.length < 4) { setVoidManagerPin(p => p + '0'); setVoidAuthError(''); } }}
                    style={{ padding: '13px 0', fontSize: 18, fontWeight: 600, background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, cursor: 'pointer', color: '#111827' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#f3f4f6'}
                    onMouseLeave={e => e.currentTarget.style.background = '#f9fafb'}
                  >0</button>
                  <button type="button" onClick={() => { setVoidManagerPin(p => p.slice(0, -1)); setVoidAuthError(''); }}
                    style={{ padding: '13px 0', fontSize: 14, fontWeight: 700, background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, cursor: 'pointer', color: '#4b5563', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    title="Backspace [⌫]"
                  >⌫</button>
                </div>

                {/* Keyboard hint */}
                <div style={{ marginTop: 10, fontSize: 10, color: '#9ca3af', textAlign: 'center' }}>
                  <kbd style={{ background: '#f1f5f9', border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px', fontSize: 9 }}>0–9</kbd> type &nbsp;
                  <kbd style={{ background: '#f1f5f9', border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px', fontSize: 9 }}>⌫</kbd> delete &nbsp;
                  <kbd style={{ background: '#f1f5f9', border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px', fontSize: 9 }}>Del</kbd> clear
                </div>
              </div>
            </div>

            {/* Error Banner */}
            {voidAuthError && (
              <div style={{ margin: '0 18px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '9px 12px', fontSize: 12, color: '#b91c1c', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}>
                <span></span>{voidAuthError}
              </div>
            )}

            {/* Footer Buttons */}
            <div style={{ display: 'flex', gap: 10, padding: '14px 18px' }}>
              <button type="button" onClick={() => setShowVoidModal(false)}
                style={{ flex: 1, padding: '11px', border: '1.5px solid #d1d5db', borderRadius: 9, fontSize: 13, fontWeight: 600, background: '#fff', color: '#4b5563', cursor: 'pointer' }}
                onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'}
                onMouseLeave={e => e.currentTarget.style.background = '#fff'}
              >
                Cancel [Esc]
              </button>
              <button type="button" onClick={handleVoidSubmit}
                style={{ flex: 2, padding: '11px', background: '#991b1b', color: '#fff', border: 'none', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.9'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}
              >
                 Authorize &amp; Void [Ctrl+Enter]
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Animation Styles */}
      <style>{`
        @keyframes scanline {
          0%   { top: 10%; }
          50%  { top: 85%; }
          100% { top: 10%; }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        kbd {
          font-family: inherit;
          box-shadow: 0 1px 0 rgba(0,0,0,0.15);
        }
      `}</style>
    </Layout>
  );
}