import { useEffect, useRef, useState } from 'react';

export function useScanCamera() {
    const version = useRef(0);
    const stream = useRef<MediaStream | null>(null);
    const video = useRef<HTMLVideoElement>(null);
    const [open, setOpen] = useState(false);
    const [starting, setStarting] = useState(false);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);

    function stopTracks() {
        version.current++;
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
    }

    function stop() {
        stopTracks();
        if (video.current) video.current.srcObject = null;
        setOpen(false);
        setReady(false);
        setStarting(false);
    }

    useEffect(() => {
        window.addEventListener('pagehide', stop);
        return () => {
            window.removeEventListener('pagehide', stop);
            stopTracks();
        };
    }, []);

    useEffect(() => {
        if (open && video.current) video.current.srcObject = stream.current;
    }, [open]);

    async function start() {
        const attempt = ++version.current;
        setStarting(true);
        setFailed(false);
        try {
            const current = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
                audio: false,
            });
            if (version.current !== attempt) {
                current.getTracks().forEach((track) => track.stop());
                return;
            }
            stream.current = current;
            setOpen(true);
        } catch {
            if (version.current === attempt) setFailed(true);
        } finally {
            if (version.current === attempt) setStarting(false);
        }
    }

    function capture(): HTMLCanvasElement | null {
        const frame = video.current;
        if (!frame?.videoWidth || !frame.videoHeight) return null;
        const canvas = document.createElement('canvas');
        canvas.width = frame.videoWidth;
        canvas.height = frame.videoHeight;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return null;
        ctx.drawImage(frame, 0, 0);
        return canvas;
    }

    return { video, open, starting, ready, failed, setReady, start, stop, capture };
}
