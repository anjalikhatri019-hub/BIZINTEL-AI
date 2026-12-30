
"use client";

import { useState, type ChangeEvent } from "react";

interface UploadedFile {
  filename: string;
  file_type: string;
  file_size_bytes: number;
  status: string;
}

const ALLOWED_EXTENSIONS = [
  ".csv",
  ".xlsx",
  ".xls",
  ".pdf",
  ".json",
  ".xml",
];

const MAX_FILE_SIZE = 20 * 1024 * 1024;

export default function DataUpload() {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<UploadedFile[]>([]);
  const [error, setError] = useState("");

  function handleFileSelection(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(event.target.files ?? []);
    const validFiles: File[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const extension = file.name.slice(
        file.name.lastIndexOf(".")
      ).toLowerCase();

      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        errors.push(`${file.name}: unsupported format`);
        continue;
      }

      if (file.size === 0) {
        errors.push(`${file.name}: empty file`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name}: exceeds 20 MB`);
        continue;
      }

      validFiles.push(file);
    }

    setSelectedFiles(validFiles);
    setResults([]);
    setError(errors.join(". "));
    event.target.value = "";
  }

  async function uploadFiles() {
    if (selectedFiles.length === 0) {
      setError("Please select a file first.");
      return;
    }

    setUploading(true);
    setError("");
    setResults([]);

    const successfulUploads: UploadedFile[] = [];
    const failedUploads: string[] = [];

    for (const file of selectedFiles) {
      const formData = new FormData();
      formData.append("file", file);

      try {
        const response = await fetch(
          "http://127.0.0.1:8000/upload",
          {
            method: "POST",
            body: formData,
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.detail || "Upload failed."
          );
        }

        successfulUploads.push(data);
        setResults([...successfulUploads]);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Unknown upload error";

        failedUploads.push(`${file.name}: ${message}`);
      }
    }

    if (failedUploads.length > 0) {
      setError(failedUploads.join(". "));
    }

    setUploading(false);
  }

  function removeFile(indexToRemove: number) {
    setSelectedFiles((previousFiles) =>
      previousFiles.filter(
        (_, index) => index !== indexToRemove
      )
    );
  }

  function formatFileSize(bytes: number) {
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  return (
    <div className="data-upload">
      <input
        id="business-file-input"
        type="file"
        multiple
        accept={ALLOWED_EXTENSIONS.join(",")}
        onChange={handleFileSelection}
        hidden
      />

      <label
        htmlFor="business-file-input"
        className="data-upload-dropzone"
      >
        <span className="data-upload-icon">↑</span>

        <strong>
          Bring your business data together
        </strong>

        <span>
          Select files exported from the tools you already use.
        </span>

        <span className="data-upload-button">
          Browse files
        </span>

        <small>
          CSV, Excel, PDF, JSON and XML · Maximum 20 MB per file
        </small>
      </label>

      {error && (
        <p className="data-upload-error">
          {error}
        </p>
      )}

      {selectedFiles.length > 0 && (
        <div className="selected-files">
          <div className="selected-files-heading">
            <strong>
              Selected files ({selectedFiles.length})
            </strong>
          </div>

          {selectedFiles.map((file, index) => (
            <div
              className="selected-file"
              key={`${file.name}-${file.lastModified}-${index}`}
            >
              <div className="selected-file-info">
                <span className="selected-file-icon">
                  ▤
                </span>

                <div>
                  <strong>{file.name}</strong>
                  <small>
                    {formatFileSize(file.size)}
                  </small>
                </div>
              </div>

              <button
                type="button"
                className="remove-file-button"
                onClick={() => removeFile(index)}
                disabled={uploading}
                aria-label={`Remove ${file.name}`}
              >
                ×
              </button>
            </div>
          ))}

          <button
            type="button"
            className="data-upload-button"
            onClick={uploadFiles}
            disabled={uploading}
          >
            {uploading ? "Uploading..." : "Upload to BIZINTEL AI"}
          </button>
        </div>
      )}

      {results.length > 0 && (
        <div className="upload-results">
          <strong>Successfully received files</strong>

          {results.map((result, index) => (
            <div key={`${result.filename}-${index}`}>
              <span>✓ {result.filename}</span>
              <small>
                {result.file_type} ·{" "}
                {formatFileSize(result.file_size_bytes)}
              </small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
