cmake_minimum_required(VERSION 3.20)
project(comparison-ua-parser-cpp LANGUAGES CXX)

set(BUILD_SHARED OFF CACHE BOOL "" FORCE)
set(BUILD_STATIC ON CACHE BOOL "" FORCE)
set(BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(BUILD_BENCHMARKS OFF CACHE BOOL "" FORCE)
add_subdirectory(source uap-cpp-build)

add_executable(comparison-ua-parser-cpp scripts/parse.cpp)
target_compile_features(comparison-ua-parser-cpp PRIVATE cxx_std_20)
target_include_directories(comparison-ua-parser-cpp PRIVATE source)
target_link_libraries(comparison-ua-parser-cpp PRIVATE uap-cpp-static)
