#include <sys/resource.h>

#include <chrono>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

#include "UaParser"

namespace {
using Clock = std::chrono::steady_clock;

double seconds(Clock::time_point start) {
  return std::chrono::duration<double>(Clock::now() - start).count();
}

void quoted(std::ostream& out, const std::string& value) {
  out << '"';
  constexpr char digits[] = "0123456789abcdef";
  for (unsigned char character : value) {
    switch (character) {
      case '"':
        out << "\\\"";
        break;
      case '\\':
        out << "\\\\";
        break;
      case '\n':
        out << "\\n";
        break;
      case '\r':
        out << "\\r";
        break;
      case '\t':
        out << "\\t";
        break;
      default:
        if (character < 0x20) {
          out << "\\u00" << digits[character >> 4] << digits[character & 0xf];
        } else {
          out << character;
        }
    }
  }
  out << '"';
}

void optional(std::ostream& out, const std::string& value) {
  if (value.empty())
    out << "null";
  else
    quoted(out, value);
}

std::string version(const uap_cpp::Agent& agent) {
  if (agent.major.empty()) return {};
  std::string result = agent.major;
  for (const auto* part : {&agent.minor, &agent.patch, &agent.patch_minor}) {
    if (!part->empty()) result += "." + *part;
  }
  return result;
}

std::uint64_t memory_used() {
  rusage usage{};
  if (getrusage(RUSAGE_SELF, &usage) != 0) return 0;
#ifdef __APPLE__
  return static_cast<std::uint64_t>(usage.ru_maxrss);
#else
  return static_cast<std::uint64_t>(usage.ru_maxrss) * 1024;
#endif
}

void emit_result(std::ostream& out, const std::string& agent,
                 const uap_cpp::UserAgent& parsed, double elapsed) {
  out << "{\"useragent\":";
  quoted(out, agent);
  out << ",\"parsed\":{\"browser\":{\"name\":";
  optional(out, parsed.browser.family);
  out << ",\"version\":";
  optional(out, version(parsed.browser));
  out << "},\"platform\":{\"name\":";
  optional(out, parsed.os.family);
  out << ",\"version\":";
  optional(out, version(parsed.os));
  out << "},\"device\":{\"name\":";
  optional(out, parsed.device.model);
  out << ",\"brand\":";
  optional(out, parsed.device.brand);
  out << ",\"type\":null,\"ismobile\":null}},\"time\":" << elapsed << '}';
}
}  // namespace

int main(int argc, char* argv[]) {
  const auto started = Clock::now();
  if (argc < 2) {
    std::cerr << "Pass a user-agent file\n";
    return 1;
  }
  const bool benchmark = argc > 2 && std::string(argv[2]) == "--benchmark";
  const auto adapter_dir =
      std::filesystem::canonical(argv[0]).parent_path().parent_path().string();
  std::ifstream input(argv[1]);
  if (!input) {
    std::cerr << "Cannot open user-agent file\n";
    return 1;
  }
  try {
    uap_cpp::UserAgentParser parser(adapter_dir +
                                    "/data/uap-core/regexes.yaml");
    const double init_time = seconds(started);
    double parse_time = 0;
    bool first = true;
    std::cout << std::setprecision(15) << "{\"results\":[";
    std::string agent;
    while (std::getline(input, agent)) {
      if (!agent.empty() && agent.back() == '\r') agent.pop_back();
      if (agent.empty()) continue;
      const auto before = Clock::now();
      const auto parsed = parser.parse(agent);
      const double elapsed = seconds(before);
      parse_time += elapsed;
      if (benchmark) continue;
      if (!first) std::cout << ',';
      first = false;
      emit_result(std::cout, agent, parsed, elapsed);
    }
    if (!input.eof()) {
      std::cerr << "Failed reading user-agent file\n";
      return 1;
    }
    std::cout << "],\"parse_time\":" << parse_time
              << ",\"init_time\":" << init_time
              << ",\"memory_used\":" << memory_used()
              << ",\"version\":\"1.0.0+bc4494c\"}\n";
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
  }
}
