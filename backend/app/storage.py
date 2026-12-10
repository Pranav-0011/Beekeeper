import mimetypes
import os

from app.config import IS_VERCEL, settings


async def store_public_file(pathname: str, content: bytes, content_type: str | None = None) -> str:
    if IS_VERCEL:
        from vercel import blob

        result = await blob.put_blob(
            pathname,
            content,
            access="public",
            content_type=content_type or mimetypes.guess_type(pathname)[0],
            add_random_suffix=True,
        )
        return result.url

    destination = os.path.join(settings.STORAGE_DIR, pathname)
    os.makedirs(os.path.dirname(destination), exist_ok=True)
    with open(destination, "wb") as file:
        file.write(content)
    return f"/storage/{pathname.replace(os.sep, '/')}"
