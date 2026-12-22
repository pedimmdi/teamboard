// Retain the native Markdown fields so saving drafts also works without JavaScript.
(() => {
    "use strict";

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function setupEditor(field, uploadChange) {
        const fa = field.lang === "fa";
        const label = (en, persian) => fa ? persian : en;
        const panel = element("div", "blog-editor");
        panel.dir = field.dir;
        panel.lang = field.lang;
        const toolbar = element("div", "editor-tools");
        toolbar.setAttribute("role", "group");
        toolbar.setAttribute("aria-label", label("Format article", "ابزارهای نگارش"));
        const preview = element("div", "editor-preview");
        preview.hidden = true;
        const stats = element("div", "editor-stats");
        const notice = element("div", "editor-notice");
        notice.setAttribute("role", "status");
        field.before(panel);
        panel.append(toolbar, field, preview, notice, stats);

        const number = new Intl.NumberFormat(field.lang);
        function count() {
            const words = field.value.match(/\S+/gu)?.length || 0;
            stats.textContent = number.format(words) + label(" words", " واژه") + " · " +
                number.format(Math.ceil(words / 200)) + label(" min read", " دقیقه مطالعه");
        }
        field.addEventListener("input", count);
        count();

        function button(caption, title, action) {
            const control = element("button", null, caption);
            control.type = "button";
            if (/^[\x20-\x7E]+$/.test(caption)) control.dir = "ltr";
            control.title = title;
            control.setAttribute("aria-label", title);
            control.addEventListener("click", action);
            toolbar.append(control);
            return control;
        }

        function replace(text, offset = text.length, length = 0) {
            const start = field.selectionStart;
            const size = field.value.length - (field.selectionEnd - start) + text.length;
            if (size > field.maxLength) {
                notice.textContent = label("Article is too long", "متن از حد مجاز طولانی‌تر است");
                return;
            }
            notice.textContent = "";
            field.setRangeText(text);
            field.focus();
            field.setSelectionRange(start + offset, start + offset + length);
            field.dispatchEvent(new Event("input", { bubbles: true }));
        }

        const selected = () => field.value.slice(field.selectionStart, field.selectionEnd);
        function wrap(before, after = before, sample = label("Text", "متن")) {
            const text = selected() || sample;
            replace(before + text + after, before.length, text.length);
        }
        function prefix(marker) {
            const start = field.value.slice(0, field.selectionStart).lastIndexOf("\n") + 1;
            const end = field.value.indexOf("\n", field.selectionEnd);
            field.setSelectionRange(start, end === -1 ? field.value.length : end);
            const lines = (selected() || label("Text", "متن")).split("\n");
            const formatted = lines.map((line, i) => (marker || (i + 1) + ". ") + line);
            replace(formatted.join("\n"), formatted[0].length - lines[0].length, lines[0].length);
        }

        button("H2", label("Heading", "تیتر اصلی"), () => prefix("## "));
        button("H3", label("Subheading", "زیرتیتر"), () => prefix("### "));
        button("B", label("Bold", "پررنگ"), () => wrap("**"));
        button("I", label("Italic", "مورب"), () => wrap("*"));
        button("•", label("Bullet list", "فهرست نشانه‌دار"), () => prefix("- "));
        button("1.", label("Numbered list", "فهرست شماره‌دار"), () => prefix(""));
        button("❝", label("Quote", "نقل‌قول"), () => prefix("> "));
        button("</>", label("Code block", "قطعه‌کد"), () => wrap("\n\n\x60\x60\x60\n", "\n\x60\x60\x60\n\n", "code"));
        button("―", label("Divider", "جداکننده"), () => replace("\n\n---\n\n"));
        button(label("Link", "پیوند"), label("Insert link", "درج پیوند"), () => {
            const href = window.prompt(label("Link address", "نشانی پیوند"), "https://");
            if (!href) return;
            if (!/^https?:\/\/[^\s<>]+$/i.test(href)) {
                notice.textContent = label("Use an HTTP or HTTPS address", "نشانی را با http یا https وارد کنید");
                return;
            }
            wrap("[", "](<" + href + ">)", label("Link title", "عنوان پیوند"));
        });

        async function send(url, body, done) {
            const uploading = url === field.dataset.uploadUrl;
            if (uploading) uploadChange(1);
            toolbar.querySelectorAll("button").forEach(control => { control.disabled = true; });
            field.readOnly = true;
            notice.textContent = uploading
                ? label("Uploading image…", "در حال بارگذاری تصویر…")
                : label("Please wait…", "کمی صبر کنید…");
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 60000);
            try {
                const csrf = field.form.querySelector("[name=csrfmiddlewaretoken]").value;
                const response = await fetch(url, {
                    method: "POST", body, mode: "same-origin", headers: { "X-CSRFToken": csrf }, signal: controller.signal,
                });
                const data = await response.json();
                if (!response.ok) {
                    notice.textContent = data.error || label("Request failed", "درخواست انجام نشد");
                    return;
                }
                notice.textContent = "";
                done(data);
            } catch {
                notice.textContent = label("Check your connection and try again", "اتصال را بررسی و دوباره تلاش کنید");
            } finally {
                clearTimeout(timer);
                if (uploading) uploadChange(-1);
                field.readOnly = false;
                toolbar.querySelectorAll("button").forEach(control => { control.disabled = !preview.hidden && control !== toggle; });
            }
        }

        button(label("Image", "تصویر"), label("Upload image", "بارگذاری تصویر"), () => {
            const file = element("input");
            file.type = "file";
            file.accept = "image/png,image/jpeg,image/webp";
            file.addEventListener("change", () => {
                const image = file.files[0];
                if (!image) return;
                if (image.size > 5 * 1024 * 1024) {
                    notice.textContent = label("Choose an image up to 5 MB", "حجم تصویر باید حداکثر ۵ مگابایت باشد");
                    return;
                }
                const description = window.prompt(label("Image description (alt text)", "توضیح کوتاه تصویر برای متن جایگزین"), selected());
                if (description === null) return;
                const alt = description.replace(/[\[\]\\]/g, "\\$&").replace(/\s+/g, " ").trim();
                const body = new FormData();
                body.append("image", image);
                send(field.dataset.uploadUrl, body, data => replace("\n\n![" + alt + "](" + data.url + ")\n\n"));
            });
            file.click();
        });

        const toggle = button(label("Preview", "پیش‌نمایش"), label("Preview article", "پیش‌نمایش مقاله"), () => {
            if (!preview.hidden) {
                toolbar.querySelectorAll("button").forEach(control => { control.disabled = false; });
                preview.hidden = true;
                field.hidden = false;
                toggle.textContent = label("Preview", "پیش‌نمایش");
                toggle.setAttribute("aria-label", toggle.title = label("Preview article", "پیش‌نمایش مقاله"));
                field.focus();
                return;
            }
            send(field.dataset.previewUrl, new URLSearchParams({ content: field.value }), data => {
                // Only the server-rendered, HTML-disabled CommonMark preview is inserted.
                const document = new DOMParser().parseFromString(data.html, "text/html");
                preview.replaceChildren(...document.body.childNodes);
                field.hidden = true;
                preview.hidden = false;
                toggle.textContent = label("Edit", "ویرایش");
                toggle.setAttribute("aria-label", toggle.title = label("Edit article", "ویرایش مقاله"));
            });
        });
        toggle.className = "editor-toggle";
    }

    function setupSearchPreview(suffix) {
        const field = name => document.getElementById("id_" + name + suffix);
        const title = field("seo_title");
        const summary = field("seo_description");
        if (!title || !summary) return;
        const panel = element("div", "editor-search");
        panel.dir = suffix ? "rtl" : "ltr";
        const heading = element("strong");
        const description = element("div");
        const count = element("small");
        panel.append(heading, description, count);
        summary.closest(".form-row").append(panel);
        function update() {
            // Match articleMetadata and publicMetadata in the website client.
            const articleTitle = field("title").value.trim();
            const seoTitle = title.value.trim() || articleTitle;
            const brand = suffix ? "تیم بورد" : "TeamBoard";
            heading.textContent = !seoTitle || /TeamBoard|تیم بورد/.test(seoTitle) ? seoTitle : seoTitle + " | " + brand;
            const fallback = suffix
                ? articleTitle + " را در وبلاگ تیم بورد بخوانید"
                : "Read “" + articleTitle + "” on the TeamBoard blog";
            description.textContent = summary.value.trim() || field("excerpt").value.trim() || (articleTitle ? fallback : "");
            const sizes = [heading, description].map(node => new Intl.NumberFormat(suffix ? "fa" : "en").format(Array.from(node.textContent).length));
            count.textContent = suffix
                ? "عنوان " + sizes[0] + " نویسه · توضیح " + sizes[1] + " نویسه"
                : "Title " + sizes[0] + " characters · Description " + sizes[1] + " characters";
        }
        [title, summary, field("title"), field("excerpt")].forEach(input => input.addEventListener("input", update));
        update();
    }

    document.addEventListener("DOMContentLoaded", () => {
        const fields = document.querySelectorAll("textarea[data-preview-url]");
        if (!fields.length) return;
        // Both language editors share the same Django form. Keep every save action
        // disabled until the last upload has finished inserting its Markdown.
        const form = fields[0].form;
        const buttons = form.querySelectorAll('[type="submit"]:enabled');
        let uploads = 0;
        function uploadChange(delta) {
            uploads += delta;
            buttons.forEach(button => { button.disabled = uploads > 0; });
        }
        form.addEventListener("submit", event => {
            if (uploads) event.preventDefault();
        });
        fields.forEach(field => setupEditor(field, uploadChange));
        setupSearchPreview("");
        setupSearchPreview("_fa");
    });
})();
