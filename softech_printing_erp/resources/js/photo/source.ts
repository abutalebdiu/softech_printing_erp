import { useEffect, useRef, useState } from 'react';
import { decodeLocalImage, LocalImageError, type LocalImageErrorCode } from './localImage';

type InputError = LocalImageErrorCode | 'cameraError';

export function usePhotoSource(onReplace: () => void) {
    const original = useRef<ImageBitmap | null>(null);
    const stream = useRef<MediaStream | null>(null);
    const video = useRef<HTMLVideoElement>(null);
    const revision = useRef(0);
    const [source, setSource] = useState<ImageBitmap | null>(null);
    const [error, setError] = useState<InputError | null>(null);
    const [loading, setLoading] = useState(false);
    const [camera, setCamera] = useState(false);
    const [cameraReady, setCameraReady] = useState(false);

    useEffect(() => () => {
        revision.current++;
        stream.current?.getTracks().forEach((track) => track.stop());
        original.current?.close();
    }, []);

    useEffect(() => {
        if (camera && video.current) video.current.srcObject = stream.current;
    }, [camera]);

    function stopCamera() {
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
        if (video.current) video.current.srcObject = null;
        setCamera(false);
        setCameraReady(false);
    }

    async function decode(input: File | HTMLCanvasElement) {
        const version = ++revision.current;
        stopCamera();
        setError(null);
        setLoading(true);
        try {
            const bitmap = await decodeLocalImage(input);
            if (version !== revision.current) {
                bitmap.close();
                return;
            }
            original.current?.close();
            original.current = bitmap;
            onReplace();
            setSource(bitmap);
        } catch (failure) {
            if (version === revision.current) setError(failure instanceof LocalImageError ? failure.code : 'invalidImage');
        } finally {
            if (version === revision.current) setLoading(false);
        }
    }

    async function openCamera() {
        const version = ++revision.current;
        if (camera) {
            stopCamera();
            setLoading(false);
            return;
        }
        setError(null);
        setLoading(true);
        try {
            const requested = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'user' }, width: { ideal: 1600 }, height: { ideal: 1200 } },
                audio: false,
            });
            if (version !== revision.current) {
                requested.getTracks().forEach((track) => track.stop());
                return;
            }
            stream.current = requested;
            setCamera(true);
        } catch {
            if (version === revision.current) setError('cameraError');
        } finally {
            if (version === revision.current) setLoading(false);
        }
    }

    function takePhoto() {
        const frame = video.current;
        if (!frame?.videoWidth || !frame.videoHeight) return;
        const canvas = document.createElement('canvas');
        canvas.width = frame.videoWidth;
        canvas.height = frame.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            setError('cameraError');
            return;
        }
        ctx.drawImage(frame, 0, 0);
        void decode(canvas);
    }

    return { source, error, loading, camera, cameraReady, video, decode, openCamera, takePhoto, setCameraReady };
}
