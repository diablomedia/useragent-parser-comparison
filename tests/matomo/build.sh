#!/bin/bash

parent_path=$( cd "$(dirname "${BASH_SOURCE}")" ; pwd -P )

php -d display_errors=0 -d log_errors=0 $parent_path/scripts/build.php "$@"
