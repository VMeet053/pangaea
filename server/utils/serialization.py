from bson import ObjectId


def json_safe(value):
    """Recursively convert Mongo/BSON values before returning API JSON."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, dict):
        return {str(key): json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [json_safe(item) for item in value]
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    if hasattr(value, "to_decimal"):
        try:
            return float(value.to_decimal())
        except Exception:
            return str(value)
    if value.__class__.__module__.startswith("bson") and not isinstance(value, (str, int, float, bool)):
        return str(value)
    return value
