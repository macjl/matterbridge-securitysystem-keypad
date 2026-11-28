#include <node_api.h>
#include <linux/input.h>
#include <sys/ioctl.h>
#include <errno.h>
#include <string.h>

static napi_value grab(napi_env env, napi_callback_info info) {
  size_t argc = 2; napi_value args[2], result; int32_t fd; bool enabled;
  napi_get_cb_info(env, info, &argc, args, NULL, NULL);
  if (argc != 2 || napi_get_value_int32(env, args[0], &fd) != napi_ok || napi_get_value_bool(env, args[1], &enabled) != napi_ok) {
    napi_throw_type_error(env, NULL, "grab(fd, enabled)"); return NULL;
  }
  if (ioctl(fd, EVIOCGRAB, enabled ? 1 : 0) < 0) { napi_throw_error(env, NULL, strerror(errno)); return NULL; }
  napi_get_undefined(env, &result); return result;
}
static napi_value name(napi_env env, napi_callback_info info) {
  size_t argc = 1; napi_value arg, result; int32_t fd; char buffer[256] = {0};
  napi_get_cb_info(env, info, &argc, &arg, NULL, NULL);
  if (argc != 1 || napi_get_value_int32(env, arg, &fd) != napi_ok) { napi_throw_type_error(env, NULL, "name(fd)"); return NULL; }
  if (ioctl(fd, EVIOCGNAME(sizeof(buffer)), buffer) < 0) { napi_throw_error(env, NULL, strerror(errno)); return NULL; }
  napi_create_string_utf8(env, buffer, NAPI_AUTO_LENGTH, &result); return result;
}
static napi_value identity(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value arg, result, value;
  int32_t fd;
  struct input_id id;
  char unique[256] = {0}, physical[256] = {0};
  napi_get_cb_info(env, info, &argc, &arg, NULL, NULL);
  if (argc != 1 || napi_get_value_int32(env, arg, &fd) != napi_ok) {
    napi_throw_type_error(env, NULL, "identity(fd)"); return NULL;
  }
  if (ioctl(fd, EVIOCGID, &id) < 0) {
    napi_throw_error(env, NULL, strerror(errno)); return NULL;
  }
  if (ioctl(fd, EVIOCGUNIQ(sizeof(unique)), unique) < 0) unique[0] = 0;
  if (ioctl(fd, EVIOCGPHYS(sizeof(physical)), physical) < 0) physical[0] = 0;
  unique[sizeof(unique) - 1] = 0;
  physical[sizeof(physical) - 1] = 0;
  napi_create_object(env, &result);
  napi_create_uint32(env, id.bustype, &value);
  napi_set_named_property(env, result, "bus", value);
  napi_create_uint32(env, id.vendor, &value);
  napi_set_named_property(env, result, "vendor", value);
  napi_create_uint32(env, id.product, &value);
  napi_set_named_property(env, result, "product", value);
  napi_create_uint32(env, id.version, &value);
  napi_set_named_property(env, result, "version", value);
  napi_create_string_utf8(env, unique, NAPI_AUTO_LENGTH, &value);
  napi_set_named_property(env, result, "unique", value);
  napi_create_string_utf8(env, physical, NAPI_AUTO_LENGTH, &value);
  napi_set_named_property(env, result, "physical", value);
  return result;
}
static bool has_key(const unsigned char *keys, unsigned int code) {
  return (keys[code / 8] & (1u << (code % 8))) != 0;
}

static napi_value is_keypad(napi_env env, napi_callback_info info) {
  size_t argc = 1; napi_value arg, result; int32_t fd;
  napi_get_cb_info(env, info, &argc, &arg, NULL, NULL);
  if (argc != 1 || napi_get_value_int32(env, arg, &fd) != napi_ok) {
    napi_throw_type_error(env, NULL, "isKeypad(fd)"); return NULL;
  }
  const unsigned int digits[] = { KEY_KP0, KEY_KP1, KEY_KP2, KEY_KP3, KEY_KP4, KEY_KP5, KEY_KP6, KEY_KP7, KEY_KP8, KEY_KP9 };
  unsigned char keys[(KEY_MAX + 8) / 8] = {0};
  bool supported = false;
  if (ioctl(fd, EVIOCGBIT(EV_KEY, sizeof(keys)), keys) >= 0) {
    bool number_row = true, keypad_digits = true;
    for (unsigned int i = 0; i < 10; i++) {
      number_row = number_row && has_key(keys, KEY_1 + i);
      keypad_digits = keypad_digits && has_key(keys, digits[i]);
    }
    supported = (number_row || keypad_digits) && (has_key(keys, KEY_ENTER) || has_key(keys, KEY_KPENTER));
  }
  napi_get_boolean(env, supported, &result);
  return result;
}

static napi_value init(napi_env env, napi_value exports) {
  napi_property_descriptor properties[] = {
    { "grab", NULL, grab, NULL, NULL, NULL, napi_default, NULL },
    { "identity", NULL, identity, NULL, NULL, NULL, napi_default, NULL },
    { "name", NULL, name, NULL, NULL, NULL, napi_default, NULL },
    { "isKeypad", NULL, is_keypad, NULL, NULL, NULL, napi_default, NULL },
  };
  napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties); return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
