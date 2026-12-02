import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { api } from "../api.js";
import { Button } from "../components/Button.jsx";
import { Input } from "../components/Input.jsx";

const SCANNER_STORAGE_KEY = "storeflow_wireless_scanner";

function readSavedScanner() {
  try {
    const saved = window.sessionStorage.getItem(SCANNER_STORAGE_KEY);
    if (!saved) {
      return null;
    }
    const parsed = JSON.parse(saved);
    if (parsed && parsed.session_id && parsed.scanner_token) {
      return parsed;
    }
  } catch (error) {
    // Ignore unavailable storage and let the scanner pair again.
  }
  return null;
}

function saveScanner(scanner) {
  try {
    if (scanner) {
      window.sessionStorage.setItem(SCANNER_STORAGE_KEY, JSON.stringify(scanner));
    } else {
      window.sessionStorage.removeItem(SCANNER_STORAGE_KEY);
    }
  } catch (error) {
    // The active page can still scan without session storage.
  }
}

export function ScannerPage() {
  const [scanner, setScanner] = useState(readSavedScanner);
  const [pairingCode, setPairingCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [connection, setConnection] = useState("disconnected");
  const [message, setMessage] = useState("");
  const [lastBarcode, setLastBarcode] = useState("");
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const readerRef = useRef(null);
  const recentScansRef = useRef(new Map());
  const cameraRunRef = useRef(0);

  useEffect(function keepScannerConnected() {
    if (!scanner) {
      setConnection("disconnected");
      return undefined;
    }

    let isCancelled = false;
    async function sendHeartbeat() {
      try {
        await api.scannerHeartbeat(scanner.session_id, scanner.scanner_token);
        if (!isCancelled) {
          setConnection("connected");
        }
      } catch (error) {
        if (!isCancelled) {
          setConnection("interrupted");
        }
      }
    }

    sendHeartbeat();
    const heartbeatTimer = window.setInterval(sendHeartbeat, 10000);
    return function stopHeartbeat() {
      isCancelled = true;
      window.clearInterval(heartbeatTimer);
    };
  }, [scanner]);

  useEffect(function stopCameraOnUnmount() {
    return function cleanup() {
      cameraRunRef.current = cameraRunRef.current + 1;
      if (controlsRef.current) {
        controlsRef.current.stop();
      }
      if (readerRef.current && typeof readerRef.current.reset === "function") {
        readerRef.current.reset();
      }
    };
  }, []);

  async function handlePair(event) {
    event.preventDefault();
    setMessage("");
    try {
      const paired = await api.pairScanner(pairingCode.trim());
      const nextScanner = {
        session_id: paired.session_id,
        scanner_token: paired.scanner_token
      };
      saveScanner(nextScanner);
      setScanner(nextScanner);
      setPairingCode("");
      setMessage("Paired with the POS. Start the camera to scan.");
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function sendBarcode(barcode) {
    const now = Date.now();
    const lastSentAt = recentScansRef.current.get(barcode);
    if (lastSentAt && now - lastSentAt < 1000) {
      return;
    }
    for (const [seenBarcode, seenAt] of recentScansRef.current) {
      if (now - seenAt >= 1000) {
        recentScansRef.current.delete(seenBarcode);
      }
    }
    recentScansRef.current.set(barcode, now);
    setLastBarcode(barcode);
    try {
      const result = await api.submitScannerBarcode(
        scanner.session_id,
        scanner.scanner_token,
        barcode
      );
      if (result.accepted) {
        setMessage("Barcode sent to the POS.");
      }
    } catch (error) {
      setConnection("interrupted");
      setMessage(error.message || "Could not send the barcode. Check the connection.");
    }
  }

  async function startCamera() {
    setMessage("");
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMessage("Camera scanning requires HTTPS on your phone. Open the secure LAN address.");
      return;
    }
    if (!videoRef.current) {
      return;
    }
    cameraRunRef.current = cameraRunRef.current + 1;
    const cameraRun = cameraRunRef.current;
    try {
      if (!readerRef.current) {
        readerRef.current = new BrowserMultiFormatReader();
      }
      setScanning(true);
      const controls = await readerRef.current.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        function onBarcode(result) {
          if (result) {
            const barcode = result.getText();
            if (barcode) {
              sendBarcode(barcode);
            }
          }
        }
      );
      if (cameraRunRef.current !== cameraRun) {
        controls.stop();
      } else {
        controlsRef.current = controls;
      }
    } catch (error) {
      if (cameraRunRef.current === cameraRun) {
        setScanning(false);
        setMessage("Could not start the camera. Allow camera access and try again.");
      }
    }
  }

  function stopCamera() {
    cameraRunRef.current = cameraRunRef.current + 1;
    if (controlsRef.current) {
      controlsRef.current.stop();
      controlsRef.current = null;
    }
    if (readerRef.current && typeof readerRef.current.reset === "function") {
      readerRef.current.reset();
    }
    setScanning(false);
  }

  async function disconnectScanner() {
    try {
      await api.disconnectPhoneScanner(scanner.session_id, scanner.scanner_token);
    } catch (error) {
      setMessage(error.message || "Could not disconnect from the POS.");
      setConnection("interrupted");
      return;
    }
    stopCamera();
    saveScanner(null);
    setScanner(null);
    setConnection("disconnected");
    setLastBarcode("");
    setMessage("Disconnected from the POS.");
  }

  let statusText = "Not connected";
  let statusClass = "bg-[#EEEEED] text-[#777777]";
  if (connection === "connected") {
    statusText = "Connected to POS";
    statusClass = "bg-[#EAF9D9] text-[#31520E]";
  } else if (connection === "interrupted") {
    statusText = "Connection interrupted — reconnecting";
    statusClass = "bg-amber-100 text-amber-800";
  }

  return (
    <main className="min-h-screen bg-[#F5F5F4] px-4 py-6 text-[#171717]">
      <div className="mx-auto max-w-md space-y-5">
        <header>
          <p className="text-sm font-semibold text-[#777777]">Duane Store POS</p>
          <h1 className="mt-1 text-2xl font-bold">Wireless Barcode Scanner</h1>
        </header>

        <div className={"inline-flex rounded-full px-3 py-1.5 text-sm font-semibold " + statusClass}>
          {statusText}
        </div>

        {!scanner && (
          <form onSubmit={handlePair} className="space-y-4 rounded-2xl border border-[#E9E9E9] bg-white p-5">
            <p className="text-sm text-[#777777]">
              Enter the pairing code shown on the POS screen.
            </p>
            <Input
              label="Pairing code"
              value={pairingCode}
              onChange={function updateCode(event) {
                setPairingCode(event.target.value);
              }}
              autoComplete="one-time-code"
              maxLength={12}
              required
            />
            <Button type="submit" variant="primary" className="w-full">
              Connect to POS
            </Button>
          </form>
        )}

        {scanner && (
          <section className="space-y-4 rounded-2xl border border-[#E9E9E9] bg-white p-4">
            <div className="overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                className="aspect-[3/4] max-h-[55vh] w-full object-cover"
                muted
                playsInline
                aria-label="Barcode camera preview"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {!scanning ? (
                <Button variant="primary" className="w-full" onClick={startCamera}>
                  Start camera
                </Button>
              ) : (
                <Button variant="secondary" className="w-full" onClick={stopCamera}>
                  Stop camera
                </Button>
              )}
              <Button variant="secondary" className="w-full" onClick={disconnectScanner}>
                Disconnect
              </Button>
            </div>
            {lastBarcode && (
              <p className="break-all text-sm text-[#777777]">
                Last scan: <span className="font-mono font-semibold text-[#171717]">{lastBarcode}</span>
              </p>
            )}
          </section>
        )}

        {message && (
          <p role="status" className="rounded-xl bg-white p-4 text-sm text-[#555555]">
            {message}
          </p>
        )}
      </div>
    </main>
  );
}
