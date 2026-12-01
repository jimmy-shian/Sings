import React from 'react';

interface ReviewSaveDialogProps {
  saveTitle: string;
  onSaveTitleChange: (title: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ReviewSaveDialog: React.FC<ReviewSaveDialogProps> = ({
  saveTitle,
  onSaveTitleChange,
  onConfirm,
  onCancel,
}) => {
  return (
    <div className="review-save-dialog">
      <span className="review-save-label">專案名稱:</span>
      <input
        type="text"
        className="input-text review-save-input"
        value={saveTitle}
        onChange={(e) => onSaveTitleChange(e.target.value)}
      />
      <button className="btn btn-primary review-save-btn" type="button" onClick={onConfirm}>
        確認保存
      </button>
      <button className="btn review-save-btn" type="button" onClick={onCancel}>
        取消
      </button>
    </div>
  );
};
