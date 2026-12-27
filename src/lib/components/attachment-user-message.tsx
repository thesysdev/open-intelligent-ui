"use client";

import { GenUIUserMessage, type UserMessageComponent } from "@openuidev/react-ui";
import { FileText, Image as ImageIcon } from "lucide-react";
import { extractUserContent, imageSource, splitAttachmentMessage } from "@/lib/attachments";
import { useLocale } from "@/lib/locale-context";

/**
 * Renders user messages that carry attachments as compact file cards and image
 * thumbnails plus the typed prompt. Every other user message is delegated to
 * the built-in GenUIUserMessage so OpenUI form-state messages keep working.
 */
export const AttachmentUserMessage: UserMessageComponent = ({ message }) => {
  const { t } = useLocale();
  const { text: messageText, images } = extractUserContent(message.content);
  const parsed = messageText ? splitAttachmentMessage(messageText) : null;

  if (!parsed && images.length === 0) return <GenUIUserMessage message={message} />;

  const prompt = parsed ? parsed.text : messageText;
  const files = parsed?.files ?? [];

  return (
    <div className="openui-shell-thread-message-user">
      <div className="openui-genui-user-message attachment-user-message">
        {images.length > 0 ? (
          <div className="attachment-user-message__images">
            {images.map((image, index) => (
              <img
                key={`${image.filename ?? "image"}-${index}`}
                src={imageSource(image)}
                alt={image.filename ?? t("attachment.imageAlt", { index: index + 1 })}
                className="attachment-user-message__image"
              />
            ))}
          </div>
        ) : null}
        {files.length > 0 ? (
          <div className="attachment-user-message__files">
            {files.map((file, index) => (
              <div className="attachment-user-message__file" key={`${file.name}-${index}`}>
                <span className="attachment-user-message__file-icon" aria-hidden="true">
                  {file.kind === "image" ? <ImageIcon size={15} /> : <FileText size={15} />}
                </span>
                <span className="attachment-user-message__file-name" title={file.name}>
                  {file.name}
                </span>
                <span className="attachment-user-message__file-tag">
                  {file.kind === "image" ? t("attachment.imageSent") : t("attachment.fileSent")}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {prompt ? (
          <div className="openui-shell-thread-message-user__content">
            <div>{prompt}</div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default AttachmentUserMessage;
